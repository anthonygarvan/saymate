import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import type { EngineLine } from './types.ts'
import { scoreToCp } from './uci.ts'
import { profileFromKnot } from './ratingCurve.ts'

export const HUMAN_SKILLS = [
  'freeCapture',
  'hanging',
  'develop',
  'pawnDiscipline',
  'castle',
  'threats',
  'forks',
  'discovered',
  'pins',
  'queenPatience',
  'wholeBoard',
  'reply',
] as const

export type HumanSkill = (typeof HUMAN_SKILLS)[number]

export type HumanProfile = {
  id: string
  skills: Record<HumanSkill, number>
  engineWeight: number
  temperature: number
  depth: number
  stockfishSkill: number
}

const VALUE: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
}

const HOME_MINOR: Record<Color, Square[]> = {
  w: ['b1', 'g1', 'c1', 'f1'],
  b: ['b8', 'g8', 'c8', 'f8'],
}

export function skillLevel(rating: number, skill: HumanSkill): number {
  return profileFromKnot(rating).skills[skill]
}

export function engineWeight(rating: number): number {
  return profileFromKnot(rating).engineWeight
}

export function humanTemperature(rating: number): number {
  return profileFromKnot(rating).temperature
}

export function emptySkills(fill = 0): Record<HumanSkill, number> {
  return Object.fromEntries(HUMAN_SKILLS.map((skill) => [skill, fill])) as Record<HumanSkill, number>
}

export function profileFromRating(rating: number): HumanProfile {
  return profileFromKnot(rating)
}

export function chooseHumanMove(
  fen: string,
  rating: number,
  lines: EngineLine[],
  lastMove = '',
  random: () => number = Math.random,
  profile: HumanProfile = profileFromRating(rating),
): string {
  const chess = new Chess(fen)
  const moves = chess.moves({ verbose: true })
  if (moves.length === 0) return ''

  const engineScores = new Map<string, number>()
  for (const line of lines) {
    const uci = line.pv[0]
    if (uci) engineScores.set(uci, scoreToCp(line.score))
  }
  const fallbackEngine = lines.length ? Math.min(...lines.map((line) => scoreToCp(line.score))) - 60 : 0
  const weight = profile.engineWeight
  const cheap = moves.map((move) => {
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`
    return {
      move,
      uci,
      human: scoreMove(chess, move.from, move.to, move.promotion, profile, lastMove, false),
    }
  })
  const bestCheap = Math.max(...cheap.map((entry) => entry.human))
  const margin = 50 + profile.temperature
  const scored = cheap.map((entry) => {
    const deep = entry.human >= bestCheap - margin || engineScores.has(entry.uci)
    const human = deep
      ? scoreMove(chess, entry.move.from, entry.move.to, entry.move.promotion, profile, lastMove, true)
      : entry.human
    const engine = engineScores.get(entry.uci) ?? fallbackEngine
    return { uci: entry.uci, score: human * (1 - weight) + engine * weight }
  })
  scored.sort((a, b) => b.score - a.score)

  const temperature = profile.temperature
  if (temperature <= 0 || scored.length === 1) return scored[0]!.uci
  const max = scored[0]!.score
  const weights = scored.map((entry) => Math.exp((entry.score - max) / temperature))
  const total = weights.reduce((sum, item) => sum + item, 0)
  let ticket = random() * total
  for (let i = 0; i < scored.length; i++) {
    ticket -= weights[i]!
    if (ticket <= 0) return scored[i]!.uci
  }
  return scored[scored.length - 1]!.uci
}

function scoreMove(
  root: Chess,
  from: Square,
  to: Square,
  promotion: PieceSymbol | undefined,
  profile: HumanProfile,
  lastMove: string,
  deep: boolean,
): number {
  const chess = new Chess(root.fen())
  const us = chess.turn()
  const moving = chess.get(from)!
  const captured = chess.get(to)
  const move = chess.move({ from, to, promotion })

  let score = material(chess, us)
  score += captureScore(captured, profile)
  score += developmentScore(moving, from, us, profile, chess)
  score += pawnScore(moving, from, to, profile, chess, us)
  score += castleScore(move.san, moving, us, profile, chess, root)
  score += queenScore(moving, captured, profile, chess)
  score += localFocusScore(from, to, lastMove, profile)
  if (!deep) return score
  score -= visionPenalty(chess, us, profile)

  const reply = profile.skills.reply
  if (reply > 0 && !chess.isGameOver()) {
    score -= reply * opponentReplyCost(chess, us)
  }
  return score
}

function captureScore(captured: { type: PieceSymbol } | undefined, profile: HumanProfile): number {
  if (!captured) return 0
  const seen = profile.skills.freeCapture
  return VALUE[captured.type] * (0.25 + 0.75 * seen)
}

function developmentScore(
  moving: { type: PieceSymbol; color: Color },
  from: Square,
  us: Color,
  profile: HumanProfile,
  chess: Chess,
): number {
  const skill = profile.skills.develop
  const developed = HOME_MINOR[us].includes(from) && (moving.type === 'n' || moving.type === 'b')
  let score = developed ? 55 * skill : 0
  if (skill < 1) {
    const minorsHome = HOME_MINOR[us].filter((square) => {
      const piece = chess.get(square)
      return piece && piece.color === us && (piece.type === 'n' || piece.type === 'b')
    }).length
    if (moving.type === 'p' && minorsHome > 0) score += 36 * (1 - skill)
    if (developed) score -= 10 * (1 - skill)
  }
  return score
}

function pawnScore(
  moving: { type: PieceSymbol },
  from: Square,
  to: Square,
  profile: HumanProfile,
  chess: Chess,
  us: Color,
): number {
  if (moving.type !== 'p') return 0
  const skill = profile.skills.pawnDiscipline
  const advanced = countAdvancedPawns(chess, us)
  const wing = from[0] === 'a' || from[0] === 'h' || to[0] === 'a' || to[0] === 'h'
  let score = 0
  if (advanced >= 3) score -= 28 * skill
  if (wing && chess.moveNumber() <= 10) score -= 18 * skill
  if (skill < 0.55 && wing) score += 16 * (1 - skill)
  return score
}

function castleScore(
  san: string,
  moving: { type: PieceSymbol },
  us: Color,
  profile: HumanProfile,
  chess: Chess,
  before: Chess,
): number {
  const skill = profile.skills.castle
  let score = 0
  if (san === 'O-O' || san === 'O-O-O') score += 90 * skill
  const kingHome = us === 'w' ? 'e1' : 'e8'
  const king = chess.get(kingHome)
  const rights = before.getCastlingRights(us)
  const canStillCastle = rights.k || rights.q
  if (moving.type === 'k' && san !== 'O-O' && san !== 'O-O-O' && canStillCastle) score -= 70 * skill
  if (king && king.type === 'k' && canStillCastle && chess.moveNumber() >= 6) score -= 22 * skill
  if (skill < 0.5 && (san === 'O-O' || san === 'O-O-O')) score -= 20
  return score
}

function queenScore(
  moving: { type: PieceSymbol },
  captured: { type: PieceSymbol } | undefined,
  profile: HumanProfile,
  chess: Chess,
): number {
  if (moving.type !== 'q' || captured) return 0
  const skill = profile.skills.queenPatience
  if (chess.moveNumber() > 8) return 0
  return -48 * skill
}

function localFocusScore(from: Square, to: Square, lastMove: string, profile: HumanProfile): number {
  if (lastMove.length < 4) return 0
  const focus = 1 - profile.skills.wholeBoard
  if (focus <= 0) return 0
  const target = lastMove.slice(2, 4) as Square
  const origin = lastMove.slice(0, 2) as Square
  const distance = Math.min(chebyshev(to, target), chebyshev(from, target), chebyshev(to, origin))
  if (distance === 0) return 70 * focus
  if (distance === 1) return 42 * focus
  if (distance === 2) return 16 * focus
  return -8 * focus
}

function visionPenalty(chess: Chess, us: Color, profile: HumanProfile): number {
  let penalty = 0
  const hanging = profile.skills.hanging
  const threats = profile.skills.threats
  const forks = profile.skills.forks
  const discovered = profile.skills.discovered
  const pins = profile.skills.pins
  if (hanging > 0) penalty += hanging * hangingLoss(chess, us)
  if (threats > 0) penalty += threats * threatLoss(chess, us)
  if (forks > 0) penalty += forks * forkLoss(chess, us)
  if (discovered > 0) penalty += discovered * discoveredLoss(chess, us)
  if (pins > 0) penalty += pins * pinLoss(chess, us)
  return penalty
}

function hangingLoss(chess: Chess, us: Color): number {
  let loss = 0
  for (const square of occupied(chess, us)) {
    const piece = chess.get(square)!
    if (piece.type === 'k') continue
    const attacked = chess.isAttacked(square, opposite(us))
    const defended = chess.isAttacked(square, us)
    if (attacked && !defended) loss += VALUE[piece.type]
    else if (attacked && cheaperAttacker(chess, square, us)) loss += VALUE[piece.type] * 0.45
  }
  return loss
}

function threatLoss(chess: Chess, us: Color): number {
  let worst = 0
  for (const move of chess.moves({ verbose: true })) {
    if (!move.captured) continue
    const victim = VALUE[move.captured]
    const defended = chess.isAttacked(move.to, us)
    const net = defended ? Math.max(0, victim - VALUE[move.piece]) : victim
    if (net > worst) worst = net
  }
  return worst
}

function forkLoss(chess: Chess, us: Color): number {
  let worst = 0
  for (const move of chess.moves({ verbose: true })) {
    chess.move(move)
    const targets = occupied(chess, us).filter((square) => {
      const piece = chess.get(square)!
      if (piece.type === 'k') return chess.isAttacked(square, opposite(us))
      return VALUE[piece.type] >= 300 && chess.attackers(square, opposite(us)).includes(move.to)
    })
    if (targets.length >= 2) {
      const values = targets.map((square) => VALUE[chess.get(square)!.type]).sort((a, b) => b - a)
      worst = Math.max(worst, values[1]!)
    }
    chess.undo()
  }
  return worst
}

function discoveredLoss(chess: Chess, us: Color): number {
  let worst = 0
  const mine = occupied(chess, us)
  const attackedBefore = new Set(mine.filter((square) => chess.isAttacked(square, opposite(us))))
  for (const move of chess.moves({ verbose: true })) {
    chess.move(move)
    for (const square of mine) {
      const piece = chess.get(square)
      if (!piece || piece.type === 'k') continue
      const revealed = chess.attackers(square, opposite(us)).some((from) => {
        if (from === move.to) return false
        return alignedThrough(from, move.from, square) && !attackedBefore.has(square)
      })
      if (revealed) worst = Math.max(worst, VALUE[piece.type] * 0.8)
    }
    chess.undo()
  }
  return worst
}

export function alignedThrough(attacker: string, blocker: string, target: string): boolean {
  const fileStep = Math.sign(target.charCodeAt(0) - attacker.charCodeAt(0))
  const rankStep = Math.sign(Number(target[1]) - Number(attacker[1]))
  if (fileStep === 0 && rankStep === 0) return false
  if (fileStep !== 0 && rankStep !== 0 && Math.abs(target.charCodeAt(0) - attacker.charCodeAt(0)) !== Math.abs(Number(target[1]) - Number(attacker[1]))) {
    return false
  }
  let file = attacker.charCodeAt(0) + fileStep
  let rank = Number(attacker[1]) + rankStep
  while (file !== target.charCodeAt(0) || rank !== Number(target[1])) {
    if (String.fromCharCode(file) === blocker[0] && String(rank) === blocker[1]) return true
    file += fileStep
    rank += rankStep
    if (file < 97 || file > 104 || rank < 1 || rank > 8) return false
  }
  return false
}

function pinLoss(chess: Chess, us: Color): number {
  let loss = 0
  const kingSquare = kingOf(chess, us)
  for (const square of occupied(chess, us)) {
    const piece = chess.get(square)!
    if (piece.type === 'k' || piece.type === 'p') continue
    chess.remove(square)
    const exposed = chess.isAttacked(kingSquare, opposite(us))
    chess.put(piece, square)
    if (exposed && chess.isAttacked(square, opposite(us))) {
      loss += VALUE[piece.type] * 0.35
    }
  }
  return loss
}

function opponentReplyCost(chess: Chess, us: Color): number {
  let best = 0
  const materialBefore = material(chess, us)
  for (const move of chess.moves({ verbose: true })) {
    if (!move.captured && move.san !== 'O-O' && move.san !== 'O-O-O') continue
    chess.move(move)
    const swing = materialBefore - material(chess, us)
    chess.undo()
    if (swing > best) best = swing
  }
  return best
}

function material(chess: Chess, us: Color): number {
  let total = 0
  for (const square of occupied(chess, 'w').concat(occupied(chess, 'b'))) {
    const piece = chess.get(square)!
    const value = piece.type === 'k' ? 0 : VALUE[piece.type]
    total += piece.color === us ? value : -value
  }
  return total
}

function countAdvancedPawns(chess: Chess, us: Color): number {
  let count = 0
  for (const square of occupied(chess, us)) {
    const piece = chess.get(square)!
    if (piece.type !== 'p') continue
    const rank = Number(square[1])
    if (us === 'w' ? rank >= 4 : rank <= 5) count++
  }
  return count
}

function cheaperAttacker(chess: Chess, square: Square, us: Color): boolean {
  const piece = chess.get(square)!
  return chess.attackers(square, opposite(us)).some((from) => VALUE[chess.get(from)!.type] < VALUE[piece.type])
}

function occupied(chess: Chess, color: Color): Square[] {
  const squares: Square[] = []
  for (const file of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    for (let rank = 1; rank <= 8; rank++) {
      const square = `${file}${rank}` as Square
      const piece = chess.get(square)
      if (piece && piece.color === color) squares.push(square)
    }
  }
  return squares
}

function kingOf(chess: Chess, color: Color): Square {
  return occupied(chess, color).find((square) => chess.get(square)?.type === 'k')!
}

function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w'
}

function chebyshev(a: string, b: string): number {
  return Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(Number(a[1]) - Number(b[1])))
}
