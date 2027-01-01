import { spawn } from 'node:child_process'
import { Chess } from 'chess.js'
import { createInterface } from 'node:readline'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chooseHumanMove } from '../src/engine/humanWeakness.ts'
import { HOLE_PLAYERS, PROBE_PLAYERS, SAMPLE_PLAYERS } from '../src/engine/samplePlayers.ts'
import { ratingOptions, weakMultiPv, weakSearchDepth } from '../src/engine/strength.ts'

const ENGINE = '/tmp/stockfish-19-lite-single.cjs'
const NATIVE_FLOOR = 1320
const TARGET = 1 / (1 + 10 ** (-50 / 400)) // 0.571 expected score for +50 Elo
const OUT = new URL('../calibration', import.meta.url).pathname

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
        // Sandbox or a dead child can reject kill; the quit command is enough.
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

function pickWeak(lines, temperature, random) {
  if (lines.length === 0) return ''
  if (temperature <= 0 || lines.length === 1) return lines[0].pv[0] ?? ''
  const scores = lines.map((line) => scoreCp(line.score))
  const max = Math.max(...scores)
  const weights = scores.map((score) => Math.exp((score - max) / temperature))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let ticket = random() * total
  for (let i = 0; i < lines.length; i++) {
    ticket -= weights[i]
    if (ticket <= 0) return lines[i].pv[0] ?? ''
  }
  return lines[lines.length - 1].pv[0] ?? ''
}

function randomMove(chess, random) {
  const moves = chess.moves({ verbose: true })
  const move = moves[Math.floor(random() * moves.length)]
  if (!move) return ''
  return `${move.from}${move.to}${move.promotion ?? ''}`
}

/** level 0 is the old floor; negative levels keep weakening by blundering more. */
export function profileForLevel(level) {
  const raw = Math.max(-60, Math.min(100, level))
  if (raw < 0) {
    const extra = -raw / 60
    return {
      skill: 0,
      depth: 1,
      temperature: Math.round(320 + extra * 180),
      blunder: 0.42 + extra * 0.46,
      multipv: 5,
    }
  }
  const t = raw / 100
  return {
    skill: Math.round(t * 12),
    depth: Math.max(1, Math.round(1 + t * 7)),
    temperature: Math.round((1 - t) * 320),
    blunder: (1 - t) ** 1.35 * 0.42,
    multipv: 5,
  }
}

async function chooseMove(engine, chess, spec, random, lastMove) {
  if (spec.native) {
    engine.send('setoption name UCI_LimitStrength value true')
    engine.send(`setoption name UCI_Elo value ${spec.elo}`)
    engine.send('setoption name Skill Level value 20')
    const result = await search(engine, chess.fen(), 'go movetime 400', 1)
    return result.bestMove
  }
  if (spec.profile) {
    engine.send('setoption name UCI_LimitStrength value false')
    engine.send(`setoption name Skill Level value ${spec.profile.stockfishSkill}`)
    engine.send('setoption name MultiPV value 5')
    const result = await search(engine, chess.fen(), `go depth ${spec.profile.depth}`, 5)
    const lines = result.lines.length ? result.lines : [{ multipv: 1, score: { cp: 0 }, pv: [result.bestMove] }]
    return chooseHumanMove(chess.fen(), 500, lines, lastMove, random, spec.profile) || result.bestMove
  }
  for (const command of ratingOptions(spec.rating)) engine.send(command)
  const result = await search(engine, chess.fen(), `go depth ${weakSearchDepth(spec.rating)}`, weakMultiPv(spec.rating))
  const lines = result.lines.length ? result.lines : [{ multipv: 1, score: { cp: 0 }, pv: [result.bestMove] }]
  return chooseHumanMove(chess.fen(), spec.rating, lines, lastMove, random) || result.bestMove
}

function applyUci(chess, uci) {
  if (!uci) return false
  const move = chess.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  })
  return Boolean(move)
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

function mulberry32(seed) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

async function playMatch(strong, weak, games, workers, seed) {
  const engines = []
  for (let i = 0; i < workers; i++) {
    const engine = startEngine()
    await boot(engine)
    engines.push(engine)
  }
  let next = 0
  let strongScore = 0
  let wins = 0
  let draws = 0
  let losses = 0
  const started = Date.now()

  async function worker(engine, workerId) {
    while (next < games) {
      const index = next++
      const strongWhite = index % 2 === 0
      const opening = OPENINGS[index % OPENINGS.length]
      const random = mulberry32(seed + index * 997)
      const result = await playGame(
        engine,
        strongWhite ? strong : weak,
        strongWhite ? weak : strong,
        opening,
        random,
      )
      const strongWon = (result === 'white' && strongWhite) || (result === 'black' && !strongWhite)
      const weakWon = (result === 'white' && !strongWhite) || (result === 'black' && strongWhite)
      if (strongWon) {
        strongScore += 1
        wins++
      } else if (weakWon) {
        losses++
      } else {
        strongScore += 0.5
        draws++
      }
      if ((index + 1) % 20 === 0 || index + 1 === games) {
        const elapsed = ((Date.now() - started) / 1000).toFixed(0)
        console.log(
          JSON.stringify({
            progress: index + 1,
            games,
            strongScore: +(strongScore / (index + 1)).toFixed(3),
            wins,
            draws,
            losses,
            elapsed,
            workerId,
          }),
        )
      }
    }
  }

  await Promise.all(engines.map((engine, index) => worker(engine, index)))
  for (const engine of engines) engine.close()
  return { games, score: strongScore / games, wins, draws, losses }
}

function nativeSpec(elo) {
  return { native: true, elo }
}

function weakSpec(rating) {
  return { native: false, rating }
}

function parsePlayer(kind, value) {
  if (kind === 'native') return nativeSpec(Number(value))
  if (kind === 'profile') {
    const profile = [...SAMPLE_PLAYERS, ...PROBE_PLAYERS].find((player) => player.id === value)
    if (!profile) throw new Error(`unknown profile ${value}`)
    return profileSpec(profile)
  }
  return weakSpec(Number(value))
}

function profileSpec(profile) {
  return { native: false, profile }
}

function contestants(set = SAMPLE_PLAYERS) {
  return [
    ...set.map((profile) => ({ id: profile.id, spec: profileSpec(profile), profile })),
    { id: 'sf1350', spec: nativeSpec(1350) },
    { id: 'sf1450', spec: nativeSpec(1450) },
  ]
}

function pairings(players) {
  const pairs = []
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) pairs.push([players[i], players[j]])
  }
  return pairs
}

function expectedScore(rating, opponent) {
  return 1 / (1 + 10 ** ((opponent - rating) / 400))
}

function fitElos(players, games) {
  const ratings = Object.fromEntries(players.map((player) => [player.id, 1000]))
  // One virtual draw against a fixed 1000 opponent keeps perfect scores finite.
  const priorGames = 0.25
  for (let iter = 0; iter < 80; iter++) {
    for (const player of players) {
      let actual = priorGames * 0.5
      let expected = priorGames * expectedScore(ratings[player.id], 1000)
      let weight = priorGames * expectedScore(ratings[player.id], 1000) * (1 - expectedScore(ratings[player.id], 1000))
      for (const game of games) {
        if (game.white !== player.id && game.black !== player.id) continue
        const opponent = game.white === player.id ? game.black : game.white
        const score = game.white === player.id ? game.whiteScore : 1 - game.whiteScore
        const p = expectedScore(ratings[player.id], ratings[opponent])
        actual += score
        expected += p
        weight += p * (1 - p)
      }
      if (weight > 0) {
        const step = (actual - expected) / ((Math.LN10 / 400) * weight)
        ratings[player.id] += Math.max(-60, Math.min(60, step))
      }
    }
  }
  return ratings
}

function scaleToStockfish(ratings) {
  const low = ratings.sf1350
  const high = ratings.sf1450
  const span = high - low
  // If the anchors came out reversed, keep the 1350 pin and the raw Elo unit.
  const scale = span > 20 ? 100 / span : 1
  return Object.fromEntries(
    Object.entries(ratings).map(([id, rating]) => [id, 1350 + (rating - low) * scale]),
  )
}

async function playBatch(workers, minutes, set = SAMPLE_PLAYERS) {
  const players = contestants(set)
  const pairs = pairings(players)
  const anchorLow = players.find((player) => player.id === 'sf1350')
  const anchorHigh = players.find((player) => player.id === 'sf1450')
  for (let i = 0; i < 10; i++) pairs.push([anchorLow, anchorHigh])
  const engines = []
  for (let i = 0; i < workers; i++) {
    const engine = startEngine()
    await boot(engine)
    engines.push(engine)
  }
  const deadline = Date.now() + minutes * 60_000
  const started = Date.now()
  const games = []
  let next = 0

  async function worker(engine) {
    while (Date.now() < deadline) {
      const index = next++
      const pair = pairs[index % pairs.length]
      const round = Math.floor(index / pairs.length)
      const swap = round % 2 === 1
      const white = swap ? pair[1] : pair[0]
      const black = swap ? pair[0] : pair[1]
      const opening = OPENINGS[index % OPENINGS.length]
      const random = mulberry32(9000 + index * 997)
      const result = await playGame(engine, white.spec, black.spec, opening, random)
      const whiteScore = result === 'white' ? 1 : result === 'black' ? 0 : 0.5
      games.push({ white: white.id, black: black.id, whiteScore, opening: opening.join(' ') })
      if (games.length % 10 === 0) {
        console.log(
          JSON.stringify({
            progress: games.length,
            elapsed: +((Date.now() - started) / 1000).toFixed(0),
            remaining: +Math.max(0, (deadline - Date.now()) / 1000).toFixed(0),
          }),
        )
        writeFileSync(`${OUT}/batch-partial.json`, JSON.stringify({ games: games.length, gamesLog: games }))
      }
    }
  }

  await Promise.all(engines.map((engine) => worker(engine)))
  for (const engine of engines) engine.close()

  const raw = fitElos(players, games)
  const scaled = scaleToStockfish(raw)
  const table = players.map((player) => ({
    id: player.id,
    games: games.filter((game) => game.white === player.id || game.black === player.id).length,
    score: +games
      .filter((game) => game.white === player.id || game.black === player.id)
      .reduce((sum, game) => sum + (game.white === player.id ? game.whiteScore : 1 - game.whiteScore), 0)
      .toFixed(1),
    rawElo: +raw[player.id].toFixed(1),
    scaledElo: +scaled[player.id].toFixed(1),
    profile: player.profile ?? null,
  }))
  const report = {
    games: games.length,
    minutes,
    workers,
    anchors: { sf1350: scaled.sf1350, sf1450: scaled.sf1450, raw1350: raw.sf1350, raw1450: raw.sf1450 },
    table,
    gamesLog: games,
  }
  writeFileSync(`${OUT}/batch.json`, JSON.stringify(report, null, 2))
  if (set !== SAMPLE_PLAYERS) writeFileSync(`${OUT}/batch-hole.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ done: true, games: games.length, table }, null, 2))
  return report
}

const mode = process.argv[2] ?? 'fit'
const workers = Number(process.argv[3] ?? 12)
mkdirSync(OUT, { recursive: true })

if (mode === 'speed') {
  const result = await playMatch(nativeSpec(1350), weakSpec(70), 8, 4, 1)
  console.log(JSON.stringify({ mode, result, target: TARGET }))
} else if (mode === 'match') {
  const strong = parsePlayer(process.argv[4], process.argv[5])
  const weak = parsePlayer(process.argv[6], process.argv[7])
  const games = Number(process.argv[8] ?? 200)
  const result = await playMatch(strong, weak, games, workers, Number(process.argv[9] ?? 11))
  console.log(JSON.stringify({ mode, result, target: TARGET }))
} else if (mode === 'fit') {
  const searchGames = Number(process.argv[4] ?? 80)
  const confirmGames = Number(process.argv[5] ?? 200)
  const fitted = [{ rating: 1350, native: true, elo: 1350 }]
  // Fit downward from the Stockfish anchor. 1350 is the first menu rating on the native ladder.
  for (let rating = 1300; rating >= 500; rating -= 50) {
    const stronger = fitted[0]
    const ceiling = stronger.native ? 92 : stronger.level - 0.75
    let low = -60
    let high = ceiling
    let best = { level: ceiling / 2, score: 0, error: 1 }
    const opponent = () => (stronger.native ? nativeSpec(stronger.elo) : weakSpec(stronger.level))
    for (let step = 0; step < 6; step++) {
      const level = (low + high) / 2
      console.log(JSON.stringify({ rating, step, level: +level.toFixed(2), low: +low.toFixed(2), high: +high.toFixed(2), games: searchGames }))
      const result = await playMatch(opponent(), weakSpec(level), searchGames, workers, 1000 + rating * 10 + step)
      const error = Math.abs(result.score - TARGET)
      console.log(JSON.stringify({ rating, level: +level.toFixed(2), score: +result.score.toFixed(3), target: +TARGET.toFixed(3), error: +error.toFixed(3) }))
      if (error < best.error) best = { level, score: result.score, error, result }
      if (result.score > TARGET) low = level
      else high = level
    }
    const trials = []
    let level = Math.min(best.level, ceiling)
    let confirm = await playMatch(opponent(), weakSpec(level), confirmGames, workers, 5000 + rating)
    trials.push({ level, score: confirm.score, confirm })
    console.log(JSON.stringify({ confirm: rating, level: +level.toFixed(2), score: +confirm.score.toFixed(3), games: confirmGames }))
    for (let adjust = 0; adjust < 4 && Math.abs(confirm.score - TARGET) > 0.045; adjust++) {
      const weaker = trials.filter((trial) => trial.score > TARGET).sort((a, b) => a.level - b.level)[0]
      const strongerTrial = trials.filter((trial) => trial.score < TARGET).sort((a, b) => b.level - a.level)[0]
      if (weaker && strongerTrial && strongerTrial.level !== weaker.level) {
        const span = strongerTrial.score - weaker.score
        const mix = span === 0 ? 0.5 : (TARGET - weaker.score) / span
        level = weaker.level + mix * (strongerTrial.level - weaker.level)
      } else {
        level += confirm.score > TARGET ? 1.75 : -1.75
      }
      level = Math.max(-60, Math.min(ceiling, level))
      if (trials.some((trial) => Math.abs(trial.level - level) < 0.2)) {
        level = Math.max(-60, Math.min(ceiling, level + (confirm.score > TARGET ? 1.25 : -1.25)))
      }
      confirm = await playMatch(opponent(), weakSpec(level), confirmGames, workers, 8000 + rating * 10 + adjust)
      trials.push({ level, score: confirm.score, confirm })
      console.log(JSON.stringify({ adjust: rating, level: +level.toFixed(2), score: +confirm.score.toFixed(3) }))
    }
    const closest = trials.reduce((bestTrial, trial) =>
      Math.abs(trial.score - TARGET) < Math.abs(bestTrial.score - TARGET) ? trial : bestTrial,
    )
    level = closest.level
    confirm = closest.confirm
    fitted.unshift({
      rating,
      native: false,
      level: +level.toFixed(2),
      profile: profileForLevel(level),
      score: confirm.score,
      confirm,
    })
    writeFileSync(`${OUT}/fit.json`, JSON.stringify({ target: TARGET, fitted }, null, 2))
    console.log(JSON.stringify({ fitted: rating, level: +level.toFixed(2), score: +confirm.score.toFixed(3) }))
  }
  console.log(JSON.stringify({ done: true, fitted }, null, 2))
} else if (mode === 'refit-low') {
  const fit = JSON.parse(await import('node:fs/promises').then((fs) => fs.readFile(`${OUT}/fit.json`, 'utf8')))
  const searchGames = Number(process.argv[4] ?? 80)
  const confirmGames = Number(process.argv[5] ?? 200)
  const kept = fit.fitted.filter((entry) => entry.rating >= 600)
  const fitted = [...kept].sort((a, b) => a.rating - b.rating)
  for (let rating = 550; rating >= 500; rating -= 50) {
    const stronger = fitted[0]
    const ceiling = stronger.level - 0.75
    let low = -60
    let high = ceiling
    let best = { level: (low + high) / 2, score: 0, error: 1 }
    const opponent = () => weakSpec(stronger.level)
    for (let step = 0; step < 6; step++) {
      const level = (low + high) / 2
      console.log(JSON.stringify({ rating, step, level: +level.toFixed(2), low: +low.toFixed(2), high: +high.toFixed(2), games: searchGames }))
      const result = await playMatch(opponent(), weakSpec(level), searchGames, workers, 3000 + rating * 10 + step)
      const error = Math.abs(result.score - TARGET)
      console.log(JSON.stringify({ rating, level: +level.toFixed(2), score: +result.score.toFixed(3), target: +TARGET.toFixed(3), error: +error.toFixed(3) }))
      if (error < best.error) best = { level, score: result.score, error, result }
      if (result.score > TARGET) low = level
      else high = level
    }
    const trials = []
    let level = Math.min(best.level, ceiling)
    let confirm = await playMatch(opponent(), weakSpec(level), confirmGames, workers, 9000 + rating)
    trials.push({ level, score: confirm.score, confirm })
    console.log(JSON.stringify({ confirm: rating, level: +level.toFixed(2), score: +confirm.score.toFixed(3), games: confirmGames }))
    for (let adjust = 0; adjust < 4 && Math.abs(confirm.score - TARGET) > 0.045; adjust++) {
      const weaker = trials.filter((trial) => trial.score > TARGET).sort((a, b) => a.level - b.level)[0]
      const strongerTrial = trials.filter((trial) => trial.score < TARGET).sort((a, b) => b.level - a.level)[0]
      if (weaker && strongerTrial && strongerTrial.level !== weaker.level) {
        const span = strongerTrial.score - weaker.score
        const mix = span === 0 ? 0.5 : (TARGET - weaker.score) / span
        level = weaker.level + mix * (strongerTrial.level - weaker.level)
      } else {
        level += confirm.score > TARGET ? 2.5 : -2.5
      }
      level = Math.max(-60, Math.min(ceiling, level))
      confirm = await playMatch(opponent(), weakSpec(level), confirmGames, workers, 12000 + rating * 10 + adjust)
      trials.push({ level, score: confirm.score, confirm })
      console.log(JSON.stringify({ adjust: rating, level: +level.toFixed(2), score: +confirm.score.toFixed(3) }))
    }
    const closest = trials.reduce((bestTrial, trial) =>
      Math.abs(trial.score - TARGET) < Math.abs(bestTrial.score - TARGET) ? trial : bestTrial,
    )
    fitted.unshift({
      rating,
      native: false,
      level: +closest.level.toFixed(2),
      profile: profileForLevel(closest.level),
      score: closest.confirm.score,
      confirm: closest.confirm,
    })
    writeFileSync(`${OUT}/fit.json`, JSON.stringify({ target: TARGET, fitted }, null, 2))
    console.log(JSON.stringify({ fitted: rating, level: +closest.level.toFixed(2), score: +closest.confirm.score.toFixed(3) }))
  }
  console.log(JSON.stringify({ done: true, fitted }, null, 2))
} else if (mode === 'batch') {
  const minutes = Number(process.argv[4] ?? 10)
  const set = process.argv[5] === 'hole' ? HOLE_PLAYERS : SAMPLE_PLAYERS
  await playBatch(workers, minutes, set)
} else if (mode === 'ladder') {
  const games = Number(process.argv[4] ?? 80)
  const rows = []
  for (let rating = 550; rating <= 1350; rating += 50) {
    const strongSpec = rating >= 1350 ? nativeSpec(1350) : weakSpec(rating)
    const weakSpecEntry = weakSpec(rating - 50)
    const result = await playMatch(strongSpec, weakSpecEntry, games, workers, 20000 + rating)
    const row = {
      strong: rating,
      weak: rating - 50,
      score: +result.score.toFixed(3),
      error: +(result.score - TARGET).toFixed(3),
      wins: result.wins,
      draws: result.draws,
      losses: result.losses,
    }
    rows.push(row)
    console.log(JSON.stringify(row))
  }
  writeFileSync(`${OUT}/verify.json`, JSON.stringify({ target: TARGET, rows }, null, 2))
  console.log(JSON.stringify({ done: true, rows }, null, 2))
} else {
  throw new Error(`unknown mode ${mode}`)
}
