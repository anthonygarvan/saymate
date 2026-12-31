import { winPercentDrop } from './winPercent.ts'

export type MoveLabel = 'Brilliant' | 'Great' | 'Best' | 'Excellent' | 'Good' | 'Inaccuracy' | 'Mistake' | 'Blunder'

export const MOVE_LABELS: MoveLabel[] = [
  'Brilliant',
  'Great',
  'Best',
  'Excellent',
  'Good',
  'Inaccuracy',
  'Mistake',
  'Blunder',
]

/**
 * Chess.com's published cutoffs, in expected points lost (1.00 = a full point).
 * https://support.chess.com/en/articles/8572705
 * Win% is 0–100, so a drop of 2 Win% is 0.02 expected points.
 */
const EXCELLENT = 2
const GOOD = 5
const INACCURACY = 10
const MISTAKE = 20

export function classifyMove(options: {
  playedUci: string
  bestUci: string
  winBefore: number
  winAfter: number
  secondBestWin?: number
  sacrifice?: boolean
}): MoveLabel {
  const { winBefore, winAfter, secondBestWin } = options
  const drop = winPercentDrop(winBefore, winAfter)
  const playedBest = options.playedUci === options.bestUci
  // Best is the engine move. Nearly best (at most 0.02 expected points lost) is Excellent.
  const bestOrNearly = playedBest || drop <= EXCELLENT

  // Chess.com Brilliant: a good piece sacrifice, best or nearly best, not left worse,
  // and not already completely winning without it.
  if (options.sacrifice && bestOrNearly && winAfter >= 50 && secondBestWin !== undefined && secondBestWin < 90) {
    return 'Brilliant'
  }
  // Chess.com Great: critical, including the only good move. We treat a 0.10 expected-points
  // gap to the second choice as "only".
  if (playedBest && secondBestWin !== undefined && winBefore - secondBestWin >= MISTAKE) return 'Great'
  if (playedBest) return 'Best'
  if (drop <= EXCELLENT) return 'Excellent'
  if (drop <= GOOD) return 'Good'
  if (drop <= INACCURACY) return 'Inaccuracy'
  if (drop <= MISTAKE) return 'Mistake'
  return 'Blunder'
}
