import { winPercentDrop } from './winPercent.ts'

export type MoveLabel = 'Best' | 'Great' | 'Good' | 'Inaccuracy' | 'Mistake' | 'Blunder'

export const MOVE_LABELS: MoveLabel[] = ['Best', 'Great', 'Good', 'Inaccuracy', 'Mistake', 'Blunder']

export function classifyMove(options: {
  playedUci: string
  bestUci: string
  winBefore: number
  winAfter: number
  secondBestWin?: number
}): MoveLabel {
  const drop = winPercentDrop(options.winBefore, options.winAfter)
  const playedBest = options.playedUci === options.bestUci
  const onlyGood =
    playedBest &&
    options.secondBestWin !== undefined &&
    options.winBefore - options.secondBestWin >= 10

  if (onlyGood) return 'Great'
  if (playedBest || drop < 2) return 'Best'
  if (drop < 5) return 'Good'
  if (drop < 10) return 'Inaccuracy'
  if (drop < 15) return 'Mistake'
  return 'Blunder'
}
