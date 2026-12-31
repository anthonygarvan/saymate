import type { ChessGame } from '../chess/game.ts'
import type { ChessEngine } from '../engine/types.ts'
import { scoreToCp } from '../engine/uci.ts'
import { classifyMove } from './classify.ts'
import { moveAccuracy, reviewSummary, type ReviewedMove } from './accuracy.ts'
import { scoreToWinPercent } from './winPercent.ts'

export type GameReview = {
  moves: ReviewedMove[]
  winPercents: number[]
  summary: ReturnType<typeof reviewSummary>
}

export async function analyzeGame(
  game: ChessGame,
  engine: ChessEngine,
  human: 'white' | 'black',
): Promise<GameReview> {
  await engine.setFullStrength()
  const winPercents: number[] = []
  const start = await engine.analyze(game.cloneAtPly(0).fen(), { depth: 12, multipv: 2 })
  winPercents.push(scoreToWinPercent(start.lines[0]?.score ?? { cp: 0 }, 'white'))

  const moves: ReviewedMove[] = []
  for (let ply = 0; ply < game.history.length; ply++) {
    const played = game.history[ply]!
    const before = await engine.analyze(played.fenBefore, { depth: 12, multipv: 2 })
    const after = await engine.analyze(played.fenAfter, { depth: 12, multipv: 1 })
    const bestUci = before.bestMove || before.lines[0]?.pv[0] || played.uci
    const winBefore = scoreToWinPercent(before.lines[0]?.score ?? { cp: scoreToCp({ cp: 0 }) }, played.side)
    const winAfterWhite = scoreToWinPercent(after.lines[0]?.score ?? { cp: 0 }, 'white')
    const winAfter = scoreToWinPercent(after.lines[0]?.score ?? { cp: 0 }, played.side)
    const second = before.lines[1]
    const secondBestWin = second ? scoreToWinPercent(second.score, played.side) : undefined
    const label = classifyMove({
      playedUci: played.uci,
      bestUci,
      winBefore,
      winAfter,
      secondBestWin,
    })
    winPercents.push(winAfterWhite)
    moves.push({
      ply: ply + 1,
      san: played.san,
      uci: played.uci,
      side: played.side,
      label,
      accuracy: moveAccuracy(winBefore, winAfter),
      fenBefore: played.fenBefore,
      winBefore,
      winAfter,
    })
  }

  return {
    moves,
    winPercents,
    summary: reviewSummary(moves, human, winPercents),
  }
}
