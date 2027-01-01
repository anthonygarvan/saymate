import { spawn } from 'node:child_process'
import { Chess } from 'chess.js'
import { createInterface } from 'node:readline'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chooseHumanMove, HUMAN_SKILLS } from '../src/engine/humanWeakness.ts'
import { RATING_KNOTS } from '../src/engine/ratingCurve.ts'

const ENGINE = '/tmp/stockfish-19-lite-single.cjs'
const OUT = new URL('../calibration/overnight', import.meta.url).pathname
const SETPOINTS = [500, 600, 700, 800, 900, 1000, 1100, 1200, 1300]
const ANCHORS = { sf1400: 1400, sf1600: 1600 }
const OPENINGS = [
  [],
  ['e2e4', 'e7e5'],
  ['e2e4', 'c7c5'],
  ['e2e4', 'e7e6'],
  ['e2e4', 'c7c6'],
  ['d2d4', 'd7d5'],
  ['d2d4', 'g8f6'],
  ['c2c4', 'e7e5'],
  ['c2c4', 'c7c5'],
  ['g1f3', 'd7d5'],
  ['g1f3', 'g8f6'],
  ['e2e4', 'd7d6'],
  ['d2d4', 'e7e6'],
  ['c2c4', 'g8f6'],
  ['e2e4', 'g8f6'],
  ['d2d4', 'd7d5', 'c2c4'],
]

const args = parseArgs(process.argv.slice(2))
const pairWorkers = Number(args['pair-workers'] ?? args.workers ?? 20)
const hours = Number(args.hours ?? 8)
const gamesPerPair = Number(args.games ?? 200)
const maxIterations = Number(args.iterations ?? 2)
const extraGames = Number(args.extra ?? 0)
const uncertaintyLimit = Number(args.uncertainty ?? 25)
const resume = Boolean(args.resume)
const deadline = Number(args.deadline ?? Date.now() + hours * 3600_000)
const SCRIPT = fileURLToPath(import.meta.url)

mkdirSync(OUT, { recursive: true })

function parseArgs(argv) {
  const parsed = {}
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue
    parsed[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true
  }
  return parsed
}

function startEngine() {
  const child = spawn('node', [ENGINE], { stdio: ['pipe', 'pipe', 'pipe'] })
  const queued = []
  const waiters = []
  createInterface({ input: child.stdout }).on('line', (line) => {
    const waiter = waiters[0]
    if (!waiter) {
      queued.push(line)
      return
    }
    waiter.lines.push(line)
    if (waiter.done(line)) {
      waiters.shift()
      waiter.resolve(waiter.lines)
    }
  })
  const send = (command) => child.stdin.write(`${command}\n`)
  const waitFor = (done) =>
    new Promise((resolve) => {
      const lines = []
      while (queued.length) {
        const line = queued.shift()
        lines.push(line)
        if (done(line)) {
          resolve(lines)
          return
        }
      }
      waiters.push({ lines, done, resolve })
    })
  return {
    send,
    waitFor,
    async ready() {
      send('isready')
      await waitFor((line) => line === 'readyok')
    },
    close() {
      try {
        send('quit')
      } catch {
        // Engine may already have exited.
      }
      try {
        child.kill()
      } catch {
        // The quit command is enough if kill is unavailable.
      }
    },
  }
}

async function boot(engine) {
  engine.send('uci')
  await engine.waitFor((line) => line === 'uciok')
  await engine.ready()
}

function parseBest(line) {
  const match = /^bestmove\s+(\S+)/.exec(line)
  if (!match) return null
  return match[1] === '(none)' ? '' : match[1]
}

function parseInfo(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null
  const depth = /\bdepth (\d+)/.exec(line)
  if (!depth) return null
  const multipv = /\bmultipv (\d+)/.exec(line)
  const cp = /\bscore cp (-?\d+)/.exec(line)
  const mate = /\bscore mate (-?\d+)/.exec(line)
  const pv = line.split(' pv ')[1]?.trim().split(/\s+/) ?? []
  return {
    multipv: multipv ? Number(multipv[1]) : 1,
    score: mate ? { mate: Number(mate[1]) } : { cp: cp ? Number(cp[1]) : 0 },
    pv,
  }
}

function scoreCp(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 10000 : score.mate < 0 ? -10000 : 0
  return score.cp ?? 0
}

async function search(engine, fen, go, multipv) {
  engine.send(`setoption name MultiPV value ${multipv}`)
  engine.send(`position fen ${fen}`)
  engine.send(go)
  const lines = await engine.waitFor((line) => parseBest(line) !== null)
  const latest = new Map()
  let bestMove = ''
  for (const line of lines) {
    const best = parseBest(line)
    if (best !== null) bestMove = best
    const info = parseInfo(line)
    if (info) latest.set(info.multipv, info)
  }
  return { bestMove, lines: [...latest.values()].sort((a, b) => a.multipv - b.multipv) }
}

function mulberry32(seed) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function cloneProfile(profile, id) {
  return {
    id,
    skills: { ...profile.skills },
    engineWeight: profile.engineWeight,
    temperature: profile.temperature,
    depth: profile.depth,
    stockfishSkill: profile.stockfishSkill,
  }
}

function currentSetpointProfiles() {
  const profiles = {}
  for (const rating of SETPOINTS) {
    const knot = RATING_KNOTS.find((entry) => entry.rating === rating)
    profiles[`r${rating}`] = cloneProfile(knot, `r${rating}`)
  }
  return profiles
}

function personas(profiles) {
  return [
    ...SETPOINTS.map((rating) => ({
      id: `r${rating}`,
      label: rating,
      spec: { native: false, profile: profiles[`r${rating}`] },
    })),
    { id: 'sf1400', label: 1400, spec: { native: true, elo: 1400 } },
    { id: 'sf1600', label: 1600, spec: { native: true, elo: 1600 } },
  ]
}

function randomTree(ids, random) {
  const nodes = [...ids]
  for (let i = nodes.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[nodes[i], nodes[j]] = [nodes[j], nodes[i]]
  }
  const pairs = []
  for (let i = 1; i < nodes.length; i++) {
    const other = nodes[Math.floor(random() * i)]
    pairs.push([nodes[i], other].sort())
  }
  return pairs
}

async function chooseMove(engine, chess, spec, random, lastMove) {
  if (spec.native) {
    engine.send('setoption name UCI_LimitStrength value true')
    engine.send(`setoption name UCI_Elo value ${spec.elo}`)
    engine.send('setoption name Skill Level value 20')
    const result = await search(engine, chess.fen(), 'go movetime 400', 1)
    return result.bestMove
  }
  engine.send('setoption name UCI_LimitStrength value false')
  engine.send(`setoption name Skill Level value ${spec.profile.stockfishSkill}`)
  engine.send('setoption name MultiPV value 5')
  const result = await search(engine, chess.fen(), `go depth ${spec.profile.depth}`, 5)
  const lines = result.lines.length ? result.lines : [{ multipv: 1, score: { cp: 0 }, pv: [result.bestMove] }]
  return chooseHumanMove(chess.fen(), 500, lines, lastMove, random, spec.profile) || result.bestMove
}

function applyUci(chess, uci) {
  if (!uci) return false
  return Boolean(
    chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    }),
  )
}

async function adjudicate(engine, chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 'black' : 'white'
  if (chess.isDraw() || chess.isGameOver()) return 'draw'
  engine.send('setoption name UCI_LimitStrength value false')
  engine.send('setoption name Skill Level value 20')
  const result = await search(engine, chess.fen(), 'go depth 10', 1)
  const cp = scoreCp(result.lines[0]?.score ?? { cp: 0 })
  const whiteCp = chess.turn() === 'w' ? cp : -cp
  if (whiteCp > 350) return 'white'
  if (whiteCp < -350) return 'black'
  return 'draw'
}

async function playGame(engine, white, black, opening, random) {
  const chess = new Chess()
  for (const uci of opening) applyUci(chess, uci)
  let plies = 0
  let lastMove = opening.at(-1) ?? ''
  while (!chess.isGameOver() && plies < 140) {
    const spec = chess.turn() === 'w' ? white : black
    const uci = await chooseMove(engine, chess, spec, random, lastMove)
    if (!applyUci(chess, uci)) break
    lastMove = uci
    plies++
  }
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 'black' : 'white'
  if (chess.isGameOver()) return 'draw'
  return adjudicate(engine, chess)
}

function expectedScore(rating, opponent) {
  return 1 / (1 + 10 ** ((opponent - rating) / 400))
}

function invert(matrix) {
  const n = matrix.length
  const a = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))])
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row
    }
    if (Math.abs(a[pivot][col]) < 1e-12) throw new Error('singular information matrix')
    ;[a[col], a[pivot]] = [a[pivot], a[col]]
    const scale = a[col][col]
    for (let j = 0; j < 2 * n; j++) a[col][j] /= scale
    for (let row = 0; row < n; row++) {
      if (row === col) continue
      const factor = a[row][col]
      for (let j = 0; j < 2 * n; j++) a[row][j] -= factor * a[col][j]
    }
  }
  return a.map((row) => row.slice(n))
}

function addGame(game, ratings, free, gradient, info, k, repeat = 1) {
  const p = expectedScore(ratings[game.white], ratings[game.black])
  const w = p * (1 - p)
  const iw = free.indexOf(game.white)
  const ib = free.indexOf(game.black)
  for (let n = 0; n < repeat; n++) {
    if (iw >= 0) gradient[iw] += k * (game.whiteScore - p)
    if (ib >= 0) gradient[ib] += k * ((1 - game.whiteScore) - (1 - p))
    if (iw >= 0) info[iw][iw] += w * k * k
    if (ib >= 0) info[ib][ib] += w * k * k
    if (iw >= 0 && ib >= 0) {
      info[iw][ib] -= w * k * k
      info[ib][iw] -= w * k * k
    }
  }
}

function fitElos(players, games) {
  const free = players.filter((player) => ANCHORS[player.id] === undefined).map((player) => player.id)
  const ratings = Object.fromEntries(players.map((player) => [player.id, ANCHORS[player.id] ?? player.label ?? 1000]))
  const k = Math.LN10 / 400
  for (let iter = 0; iter < 40; iter++) {
    const gradient = free.map(() => 0)
    const info = free.map(() => free.map(() => 0))
    for (const game of games) {
      addGame(game, ratings, free, gradient, info, k)
    }
    // Two virtual draws against the labeled rating keep a shutout finite.
    for (const id of free) {
      const player = players.find((entry) => entry.id === id)
      addGame({ white: id, black: `${id}-prior`, whiteScore: 0.5 }, { ...ratings, [`${id}-prior`]: player.label }, free, gradient, info, k, 2)
    }
    for (let i = 0; i < free.length; i++) info[i][i] += 1e-6
    const step = solve(info, gradient)
    let maxStep = 0
    for (let i = 0; i < free.length; i++) {
      const bounded = Math.max(-80, Math.min(80, step[i]))
      ratings[free[i]] += bounded
      ratings[free[i]] = Math.max(200, Math.min(2200, ratings[free[i]]))
      maxStep = Math.max(maxStep, Math.abs(bounded))
    }
    if (maxStep < 0.05) break
  }
  const info = free.map(() => free.map(() => 0))
  const gradient = free.map(() => 0)
  for (const game of games) addGame(game, ratings, free, gradient, info, k)
  for (const id of free) {
    const player = players.find((entry) => entry.id === id)
    addGame({ white: id, black: `${id}-prior`, whiteScore: 0.5 }, { ...ratings, [`${id}-prior`]: player.label }, free, gradient, info, k, 2)
  }
  const covariance = invert(info)
  const stderr = {}
  for (const player of players) {
    if (ANCHORS[player.id] !== undefined) {
      stderr[player.id] = 0
      continue
    }
    const index = free.indexOf(player.id)
    stderr[player.id] = Math.sqrt(Math.max(0, covariance[index][index]))
  }
  return { ratings, stderr }
}

function solve(matrix, vector) {
  const n = vector.length
  const a = matrix.map((row, i) => [...row, vector[i]])
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row
    }
    ;[a[col], a[pivot]] = [a[pivot], a[col]]
    const scale = a[col][col] || 1e-6
    for (let j = col; j <= n; j++) a[col][j] /= scale
    for (let row = 0; row < n; row++) {
      if (row === col) continue
      const factor = a[row][col]
      for (let j = col; j <= n; j++) a[row][j] -= factor * a[col][j]
    }
  }
  return a.map((row) => row[n])
}

function pairSummary(games) {
  const pairs = new Map()
  for (const game of games) {
    const key = [game.white, game.black].sort().join(' vs ')
    const row = pairs.get(key) ?? { pair: key, games: 0, scoreA: 0, a: [game.white, game.black].sort()[0] }
    row.games++
    row.scoreA += game.white === row.a ? game.whiteScore : 1 - game.whiteScore
    pairs.set(key, row)
  }
  return [...pairs.values()].map((row) => ({
    pair: row.pair,
    games: row.games,
    score: +(row.scoreA / row.games).toFixed(3),
  }))
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function mixProfiles(left, right, t, id) {
  const skills = {}
  for (const skill of HUMAN_SKILLS) skills[skill] = clamp(lerp(left.skills[skill], right.skills[skill], t), 0, 1)
  return {
    id,
    skills,
    engineWeight: clamp(lerp(left.engineWeight, right.engineWeight, t), 0, 0.95),
    temperature: clamp(lerp(left.temperature, right.temperature, t), 8, 420),
    depth: Math.round(clamp(lerp(left.depth, right.depth, t), 1, 6)),
    stockfishSkill: Math.round(clamp(lerp(left.stockfishSkill, right.stockfishSkill, t), 0, 4)),
  }
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value))
}

function isotonic(values) {
  const next = [...values]
  for (let i = 1; i < next.length; i++) next[i] = Math.max(next[i], next[i - 1] + 8)
  for (let i = next.length - 2; i >= 0; i--) next[i] = Math.min(next[i], next[i + 1] - 8)
  return next
}

function retune(profiles, ratings) {
  const measured = isotonic(SETPOINTS.map((rating) => ratings[`r${rating}`]))
  const samples = SETPOINTS.map((rating, index) => ({
    measured: measured[index],
    profile: profiles[`r${rating}`],
  }))
  const next = {}
  for (const rating of SETPOINTS) {
    next[`r${rating}`] = profileAt(samples, rating, `r${rating}`)
  }
  return next
}

function profileAt(samples, target, id) {
  if (target <= samples[0].measured) {
    const span = samples[1].measured - samples[0].measured || 1
    return mixProfiles(samples[0].profile, samples[1].profile, (target - samples[0].measured) / span, id)
  }
  const last = samples[samples.length - 1]
  const prev = samples[samples.length - 2]
  if (target >= last.measured) {
    const span = last.measured - prev.measured || 1
    return mixProfiles(prev.profile, last.profile, (target - prev.measured) / span, id)
  }
  for (let i = 0; i < samples.length - 1; i++) {
    const left = samples[i]
    const right = samples[i + 1]
    if (target >= left.measured && target <= right.measured) {
      const span = right.measured - left.measured || 1
      return mixProfiles(left.profile, right.profile, (target - left.measured) / span, id)
    }
  }
  return cloneProfile(last.profile, id)
}

function knotsFromProfiles(profiles) {
  const knots = []
  for (let rating = 500; rating <= 1300; rating += 50) {
    if (SETPOINTS.includes(rating)) {
      knots.push({ rating, ...cloneProfile(profiles[`r${rating}`], `r${rating}`) })
      continue
    }
    const low = rating - 50
    const high = rating + 50
    knots.push({ rating, ...mixProfiles(profiles[`r${low}`], profiles[`r${high}`], 0.5, `r${rating}`) })
  }
  return knots
}

function writeRatingCurve(knots) {
  const lines = []
  lines.push("import type { HumanProfile, HumanSkill } from './humanWeakness.ts'")
  lines.push('')
  lines.push('const NATIVE_ELO_FLOOR = 1320')
  lines.push('')
  lines.push('function clampRating(rating: number): number {')
  lines.push('  const stepped = Math.round(rating / 50) * 50')
  lines.push('  return Math.min(2000, Math.max(500, stepped))')
  lines.push('}')
  lines.push('')
  lines.push('export type RatingKnot = {')
  lines.push('  rating: number')
  lines.push('  skills: Record<HumanSkill, number>')
  lines.push('  engineWeight: number')
  lines.push('  temperature: number')
  lines.push('  depth: number')
  lines.push('  stockfishSkill: number')
  lines.push('}')
  lines.push('')
  lines.push('/** Parameter knots fitted so each 50-point menu step tracks the Stockfish-scaled sample ratings. */')
  lines.push('export const RATING_KNOTS: RatingKnot[] = [')
  for (const knot of knots) {
    const skills = HUMAN_SKILLS.map((skill) => `${skill}: ${round(knot.skills[skill])}`).join(', ')
    lines.push('  {')
    lines.push(`    rating: ${knot.rating},`)
    lines.push(`    skills: { ${skills} },`)
    lines.push(`    engineWeight: ${round(knot.engineWeight)},`)
    lines.push(`    temperature: ${round(knot.temperature)},`)
    lines.push(`    depth: ${knot.depth},`)
    lines.push(`    stockfishSkill: ${knot.stockfishSkill},`)
    lines.push('  },')
  }
  lines.push(']')
  lines.push('')
  lines.push(`function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function knotForRating(rating: number, knots: RatingKnot[] = RATING_KNOTS): RatingKnot {
  const value = clampRating(rating)
  if (value <= knots[0]!.rating) return knots[0]!
  for (let i = 0; i < knots.length - 1; i++) {
    const left = knots[i]!
    const right = knots[i + 1]!
    if (value >= left.rating && value <= right.rating) {
      const span = right.rating - left.rating
      const t = (value - left.rating) / span
      const skills = { ...left.skills }
      for (const skill of Object.keys(skills) as HumanSkill[]) {
        skills[skill] = lerp(left.skills[skill], right.skills[skill], t)
      }
      return {
        rating: value,
        skills,
        engineWeight: lerp(left.engineWeight, right.engineWeight, t),
        temperature: lerp(left.temperature, right.temperature, t),
        depth: Math.round(lerp(left.depth, right.depth, t)),
        stockfishSkill: Math.round(lerp(left.stockfishSkill, right.stockfishSkill, t)),
      }
    }
  }
  return knots[knots.length - 1]!
}

export function profileFromKnot(rating: number): HumanProfile {
  const value = clampRating(rating)
  if (value >= NATIVE_ELO_FLOOR) {
    const skills = { ...RATING_KNOTS[RATING_KNOTS.length - 1]!.skills }
    for (const skill of Object.keys(skills) as HumanSkill[]) skills[skill] = 1
    return {
      id: \`rating-\${value}\`,
      skills,
      engineWeight: 1,
      temperature: 0,
      depth: 12,
      stockfishSkill: 20,
    }
  }
  const knot = knotForRating(value)
  return {
    id: \`rating-\${value}\`,
    skills: { ...knot.skills },
    engineWeight: knot.engineWeight,
    temperature: knot.temperature,
    depth: knot.depth,
    stockfishSkill: knot.stockfishSkill,
  }
}
`)
  writeFileSync(new URL('../src/engine/ratingCurve.ts', import.meta.url), `${lines.join('\n')}\n`)
}

function round(value) {
  return Number(value.toFixed(4))
}

const ADJACENT_PAIRS = [
  ['r500', 'r600'],
  ['r600', 'r700'],
  ['r700', 'r800'],
  ['r800', 'r900'],
  ['r900', 'r1000'],
  ['r1000', 'r1100'],
  ['r1100', 'r1200'],
  ['r1200', 'r1300'],
  ['r1300', 'sf1400'],
  ['sf1400', 'sf1600'],
]

function pairKey(a, b) {
  return [a, b].sort().join('-vs-')
}

function pairFile(label, a, b) {
  return `${OUT}/pairs/iter-${label}/${pairKey(a, b)}.json`
}

function gamesForPair(games, a, b) {
  const key = [a, b].sort().join()
  return games.filter((game) => [game.white, game.black].sort().join() === key)
}

function readJson(path) {
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, 'utf8'))
}

async function playPairGames(engine, players, a, b, gamesEach, seed, games, label, outPath) {
  const byId = Object.fromEntries(players.map((player) => [player.id, player]))
  const started = Date.now()
  mkdirSync(dirname(outPath), { recursive: true })
  for (let index = games.length; index < gamesEach && Date.now() < deadline; index++) {
    const swap = index % 2 === 1
    const whiteId = swap ? b : a
    const blackId = swap ? a : b
    const opening = OPENINGS[index % OPENINGS.length]
    const random = mulberry32(seed + index * 997 + whiteId.length * 13)
    const result = await playGame(engine, byId[whiteId].spec, byId[blackId].spec, opening, random)
    const whiteScore = result === 'white' ? 1 : result === 'black' ? 0 : 0.5
    games.push({ white: whiteId, black: blackId, whiteScore, opening: opening.join(' '), iteration: label, index })
    writeFileSync(outPath, JSON.stringify(games))
    if (games.length % 10 === 0 || games.length === gamesEach) {
      console.log(JSON.stringify({ pair: pairKey(a, b), progress: games.length, gamesEach, label, elapsed: Math.round((Date.now() - started) / 1000) }))
    }
  }
}

function spawnPairWorker(pair, gamesEach, seed, label, profilesPath, outPath) {
  const child = spawn(
    process.execPath,
    [
      '--experimental-strip-types',
      SCRIPT,
      '--pair',
      pair.join(','),
      '--games',
      String(gamesEach),
      '--seed',
      String(seed),
      '--label',
      String(label),
      '--profiles',
      profilesPath,
      '--out',
      outPath,
      '--deadline',
      String(deadline),
    ],
    { cwd: dirname(SCRIPT) + '/..', stdio: ['ignore', 'inherit', 'inherit'] },
  )
  return new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`pair ${pair.join(' vs ')} exited ${code ?? signal}`))
    })
  })
}

async function playPairs(players, pairs, gamesEach, seed, games, label, profiles) {
  const profilesPath = `${OUT}/active-profiles.json`
  writeFileSync(profilesPath, JSON.stringify(profiles))
  mkdirSync(`${OUT}/pairs/iter-${label}`, { recursive: true })

  const pending = []
  for (const [a, b] of pairs) {
    const outPath = pairFile(label, a, b)
    const saved = readJson(outPath)
    const legacy = gamesForPair(games, a, b)
    const pairGames = Array.isArray(saved) && saved.length >= legacy.length ? saved : legacy
    writeFileSync(outPath, JSON.stringify(pairGames))
    if (pairGames.length < gamesEach) pending.push({ a, b, outPath })
  }

  console.log(JSON.stringify({ label, pairWorkers, pending: pending.length, pairs: pairs.length }))
  let next = 0
  async function worker() {
    while (next < pending.length && Date.now() < deadline) {
      const job = pending[next++]
      console.log(JSON.stringify({ startingPair: pairKey(job.a, job.b), label }))
      await spawnPairWorker([job.a, job.b], gamesEach, seed, label, profilesPath, job.outPath)
      const finished = readJson(job.outPath) ?? []
      console.log(JSON.stringify({ finishedPair: pairKey(job.a, job.b), games: finished.length, label }))
    }
  }
  const lanes = Math.max(1, Math.min(pairWorkers, pending.length || 1))
  await Promise.all(Array.from({ length: lanes }, () => worker()))

  const active = new Set(pairs.map(([a, b]) => [a, b].sort().join()))
  const kept = games.filter((game) => !active.has([game.white, game.black].sort().join()))
  games.length = 0
  games.push(...kept)
  for (const [a, b] of pairs) {
    const saved = readJson(pairFile(label, a, b))
    if (Array.isArray(saved)) games.push(...saved)
  }
  writeFileSync(`${OUT}/games.json`, JSON.stringify(games))
}

function save(name, value) {
  writeFileSync(`${OUT}/${name}`, JSON.stringify(value, null, 2))
}

function load(name) {
  const path = `${OUT}/${name}`
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, 'utf8'))
}

async function runPairWorker() {
  const [a, b] = String(args.pair).split(',')
  const gamesEach = Number(args.games ?? 200)
  const seed = Number(args.seed ?? 1)
  const label = args.label ?? '1'
  const profiles = JSON.parse(readFileSync(args.profiles, 'utf8'))
  const outPath = args.out
  const saved = readJson(outPath)
  const games = Array.isArray(saved) ? saved : []
  const players = personas(profiles)
  console.log(JSON.stringify({ pairWorker: pairKey(a, b), resumed: games.length, gamesEach, label, pid: process.pid }))
  const engine = startEngine()
  await boot(engine)
  try {
    await playPairGames(engine, players, a, b, gamesEach, seed, games, label, outPath)
  } finally {
    engine.close()
  }
  console.log(JSON.stringify({ pairWorkerDone: pairKey(a, b), games: games.length, label }))
}

function scheduledPairs() {
  if (args.schedule === 'adjacent') return ADJACENT_PAIRS.map((pair) => [...pair])
  throw new Error(`unknown schedule ${args.schedule}`)
}

async function runScheduled() {
  const label = String(args.label ?? args.schedule)
  const gamesEach = Number(args.games ?? 250)
  if (args['retune-from'] && !existsSync(`${OUT}/retune-2.json`)) {
    const previous = load('report.json')
    const ratings = previous?.eval?.ratings
    const played = previous?.profiles
    if (!ratings || !played) throw new Error('pass-2 report is missing ratings or profiles')
    if (!existsSync(`${OUT}/active-profiles-pass2.json`)) save('active-profiles-pass2.json', played)
    const profiles = retune(played, ratings)
    const knots = knotsFromProfiles(profiles)
    writeRatingCurve(knots)
    save('retune-2.json', { from: ratings, profiles, knots })
    console.log(JSON.stringify({ retuned: 'pass-2', profiles: Object.fromEntries(Object.entries(profiles).map(([id, profile]) => [id, { depth: profile.depth, stockfishSkill: profile.stockfishSkill, engineWeight: +profile.engineWeight.toFixed(3), temperature: +profile.temperature.toFixed(1) }])) }))
  }
  const profiles = load('retune-2.json')?.profiles ?? load('active-profiles.json')
  if (!profiles) throw new Error('no profiles available for scheduled games')
  const players = personas(profiles)
  const pairs = scheduledPairs()
  const games = []
  console.log(JSON.stringify({ schedule: args.schedule, label, pairs, gamesPerPair: gamesEach, pairWorkers }))
  await playPairs(players, pairs, gamesEach, Number(args.seed ?? 9100), games, label, profiles)
  const unfinished = pairs.filter(([a, b]) => (readJson(pairFile(label, a, b)) ?? []).length < gamesEach)
  if (unfinished.length) {
    save(`iteration-${label}-partial.json`, { label, games: games.length, unfinished, pairscores: pairSummary(games) })
    console.log(JSON.stringify({ partial: true, games: games.length, unfinished }))
    process.exitCode = 1
    return
  }
  const fit = fitElos(players, games)
  const report = {
    iteration: label,
    pairs,
    games: games.length,
    ratings: Object.fromEntries(Object.entries(fit.ratings).map(([id, elo]) => [id, +elo.toFixed(1)])),
    stderr: Object.fromEntries(Object.entries(fit.stderr).map(([id, se]) => [id, +se.toFixed(1)])),
    pairscores: pairSummary(games),
    errors: Object.fromEntries(SETPOINTS.map((rating) => [`r${rating}`, +(fit.ratings[`r${rating}`] - rating).toFixed(1)])),
  }
  save(`iteration-${label}.json`, { report, games, profiles })
  save(`report-${label}.json`, report)
  console.log(JSON.stringify(report))
  console.log(JSON.stringify({ done: true, games: games.length, label }))
}

async function runCoordinator() {
  const startProfiles = resume && load('start-profiles.json') ? load('start-profiles.json') : currentSetpointProfiles()
  if (!resume || !existsSync(`${OUT}/start-profiles.json`)) {
    save('start-profiles.json', startProfiles)
    save('start-knots.json', RATING_KNOTS)
  }

  let profiles = startProfiles
  const history = []
  const allGames = []
  let startIteration = 1

  if (resume) {
    const finished = load('iteration-1.json')
    if (finished) {
      history.push(finished.report)
      allGames.push(...finished.games)
      const retuned = load('retune-1.json')
      profiles = retuned?.profiles ?? retune(startProfiles, finished.report.ratings)
      startIteration = 2
      console.log(JSON.stringify({ resume: 'iteration-2', games: finished.games.length }))
    }
  }

  for (let iteration = startIteration; iteration <= maxIterations && Date.now() < deadline; iteration++) {
    const random = mulberry32(1000 + iteration * 17)
    const players = personas(profiles)
    const pairs = randomTree(players.map((player) => player.id), random)
    const savedGames = resume && iteration === 1 ? load('games.json') : null
    const games = Array.isArray(savedGames) ? savedGames.filter((game) => game.iteration === 1 || game.iteration === '1') : []
    console.log(JSON.stringify({ iteration, pairs, gamesPerPair, pairWorkers, resumed: games.length }))
    await playPairs(players, pairs, gamesPerPair, 5000 + iteration * 100, games, iteration, profiles)
    allGames.push(...games)

    let fit = fitElos(players, games)
    let sampleRound = 0
    while (
      extraGames > 0 &&
      Date.now() < deadline &&
      sampleRound < 3 &&
      SETPOINTS.some((rating) => fit.stderr[`r${rating}`] > uncertaintyLimit)
    ) {
      sampleRound++
      const wide = SETPOINTS.filter((rating) => fit.stderr[`r${rating}`] > uncertaintyLimit).map((rating) => `r${rating}`)
      const extraPairs = pairs.filter(([a, b]) => wide.includes(a) || wide.includes(b))
      for (const id of wide) {
        const current = fit.ratings[id]
        const opponent = players
          .filter((player) => player.id !== id)
          .sort((left, right) => Math.abs((fit.ratings[left.id] ?? left.label) - current) - Math.abs((fit.ratings[right.id] ?? right.label) - current))[0]
        const pair = [id, opponent.id].sort()
        if (!extraPairs.some(([a, b]) => a === pair[0] && b === pair[1])) extraPairs.push(pair)
      }
      console.log(JSON.stringify({ iteration, sampleRound, extraPairs, stderr: fit.stderr }))
      await playPairs(players, extraPairs, gamesPerPair + sampleRound * extraGames, 8000 + iteration * 100 + sampleRound, games, `${iteration}.${sampleRound}`, profiles)
      fit = fitElos(players, games)
    }

    const report = {
      iteration,
      pairs,
      games: games.length,
      ratings: Object.fromEntries(Object.entries(fit.ratings).map(([id, elo]) => [id, +elo.toFixed(1)])),
      stderr: Object.fromEntries(Object.entries(fit.stderr).map(([id, se]) => [id, +se.toFixed(1)])),
      pairscores: pairSummary(games),
      errors: Object.fromEntries(SETPOINTS.map((rating) => [`r${rating}`, +(fit.ratings[`r${rating}`] - rating).toFixed(1)])),
    }
    console.log(JSON.stringify(report))
    save(`iteration-${iteration}.json`, { report, games, profiles })

    history.push(report)

    if (iteration === maxIterations || Date.now() >= deadline) break

    profiles = retune(profiles, fit.ratings)
    const knots = knotsFromProfiles(profiles)
    writeRatingCurve(knots)
    save(`retune-${iteration}.json`, { profiles, knots })
  }

  const final = {
    hours,
    pairWorkers,
    games: allGames.length,
    history,
    profiles,
    start: history[0] ?? null,
    eval: history[1] ?? history[0] ?? null,
  }
  save('report.json', final)
  save('games.json', allGames)
  console.log(JSON.stringify({ done: true, games: allGames.length, iterations: history.length }))
}

if (args.pair) await runPairWorker()
else if (args.schedule) await runScheduled()
else await runCoordinator()
