import type { Side } from '../chess/types.ts'
import { MOVE_LABELS, type MoveLabel } from './classify.ts'
import { winPercentDrop } from './winPercent.ts'

export type ReviewedMove = {
  ply: number
  san: string
  uci: string
  side: Side
  label: MoveLabel
  accuracy: number
  fenBefore: string
  winBefore: number
  winAfter: number
}

export function moveAccuracy(winBefore: number, winAfter: number): number {
  const drop = winPercentDrop(winBefore, winAfter)
  if (drop <= 0) return 100
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669
  return Math.max(0, Math.min(100, raw))
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function harmonicMean(values: number[]): number {
  const denom = values.reduce((sum, value) => sum + 1 / Math.max(value, 1), 0)
  return values.length / denom
}

function stdev(values: number[]): number {
  if (values.length < 2) return 0.5
  const avg = mean(values)
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length
  return Math.sqrt(variance)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function gameAccuracy(moves: ReviewedMove[], side: Side, winPercents: number[]): number {
  const sideMoves = moves.filter((move) => move.side === side)
  if (sideMoves.length === 0) return 100
  const windowSize = clamp(Math.floor(winPercents.length / 10) || 2, 2, 8)
  const weights = sideMoves.map((move) => {
    const end = Math.min(winPercents.length, move.ply + 1)
    const start = Math.max(0, end - windowSize)
    return clamp(stdev(winPercents.slice(start, end)), 0.5, 12)
  })
  const weighted =
    sideMoves.reduce((sum, move, index) => sum + move.accuracy * weights[index]!, 0) /
    weights.reduce((sum, weight) => sum + weight, 0)
  return (weighted + harmonicMean(sideMoves.map((move) => move.accuracy))) / 2
}

export type CategoryCounts = Record<MoveLabel, number>

export function emptyCounts(): CategoryCounts {
  return {
    Brilliant: 0,
    Great: 0,
    Best: 0,
    Excellent: 0,
    Good: 0,
    Inaccuracy: 0,
    Mistake: 0,
    Blunder: 0,
  }
}

export function categoryCounts(moves: ReviewedMove[], side: Side): CategoryCounts {
  const counts = emptyCounts()
  for (const move of moves) {
    if (move.side === side) counts[move.label] += 1
  }
  return counts
}

export function reviewSummary(moves: ReviewedMove[], human: Side, winPercents: number[]) {
  const bot: Side = human === 'white' ? 'black' : 'white'
  return {
    humanAccuracy: gameAccuracy(moves, human, winPercents),
    botAccuracy: gameAccuracy(moves, bot, winPercents),
    humanCounts: categoryCounts(moves, human),
    botCounts: categoryCounts(moves, bot),
    labels: MOVE_LABELS,
  }
}
