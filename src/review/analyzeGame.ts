import { ChessGame, sideToMoveFromFen } from '../chess/game.ts'
import type { Side } from '../chess/types.ts'
import type { ChessEngine } from '../engine/types.ts'
import type { EngineScore } from '../engine/types.ts'
import { classifyMove } from './classify.ts'
import { moveAccuracy, reviewSummary, type ReviewedMove } from './accuracy.ts'
import { isSacrifice } from './sacrifice.ts'
import { scoreToWinPercent } from './winPercent.ts'

export type GameReview = {
  moves: ReviewedMove[]
  winPercents: number[]
  summary: ReturnType<typeof reviewSummary>
}

export type ReviewProgress = {
  done: number
  total: number
}

type PositionEval = {
  bestMove: string
  whiteWin: number
  secondWhiteWin?: number
}

const REVIEW_SEARCH = { depth: 12, multipv: 2 }

function invertScore(score: EngineScore): EngineScore {
  if (score.mate !== undefined) return { mate: -score.mate }
  return { cp: -(score.cp ?? 0) }
}

function whiteWinPercent(fen: string, score: EngineScore): number {
  const whiteScore = sideToMoveFromFen(fen) === 'white' ? score : invertScore(score)
  return scoreToWinPercent(whiteScore, 'white')
}

function winForSide(whiteWin: number, side: Side): number {
  return side === 'white' ? whiteWin : 100 - whiteWin
}

async function evaluatePosition(fen: string, engine: ChessEngine): Promise<PositionEval> {
  const position = new ChessGame(fen)
  if (position.isGameOver()) {
    const whiteWin = position.isCheckmate() ? (position.turn() === 'white' ? 0 : 100) : 50
    return { bestMove: '', whiteWin }
  }
  const analysis = await engine.analyze(fen, REVIEW_SEARCH)
  const second = analysis.lines[1]
  return {
    bestMove: analysis.bestMove || analysis.lines[0]?.pv[0] || '',
    whiteWin: whiteWinPercent(fen, analysis.lines[0]?.score ?? { cp: 0 }),
    secondWhiteWin: second ? whiteWinPercent(fen, second.score) : undefined,
  }
}

export async function analyzeGame(
  game: ChessGame,
  engine: ChessEngine,
  human: Side,
  onProgress?: (progress: ReviewProgress) => void,
): Promise<GameReview> {
  await engine.setFullStrength()
  const fens = [game.history[0]?.fenBefore ?? game.fen(), ...game.history.map((move) => move.fenAfter)]
  onProgress?.({ done: 0, total: fens.length })

  const evals: PositionEval[] = []
  for (const fen of fens) {
    evals.push(await evaluatePosition(fen, engine))
    onProgress?.({ done: evals.length, total: fens.length })
  }

  const winPercents = evals.map((entry) => entry.whiteWin)
  const moves: ReviewedMove[] = []
  for (let ply = 0; ply < game.history.length; ply++) {
    const played = game.history[ply]!
    const before = evals[ply]!
    const after = evals[ply + 1]!
    const winBefore = winForSide(before.whiteWin, played.side)
    const winAfter = winForSide(after.whiteWin, played.side)
    const label = classifyMove({
      playedUci: played.uci,
      bestUci: before.bestMove || played.uci,
      winBefore,
      winAfter,
      secondBestWin: before.secondWhiteWin !== undefined ? winForSide(before.secondWhiteWin, played.side) : undefined,
      sacrifice: isSacrifice(played),
    })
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
