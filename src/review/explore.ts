import { Chess } from 'chess.js'
import type { ChessEngine, EngineLine } from '../engine/types.ts'

export type ExploreLine = {
  multipv: number
  scoreLabel: string
  uciMoves: string[]
  sanMoves: string[]
}

export type ExploreState = {
  fen: string
  lines: ExploreLine[]
  selected: number
  ply: number
}

export function formatScore(line: EngineLine): string {
  if (line.score.mate !== undefined) return `M${line.score.mate}`
  const cp = line.score.cp ?? 0
  const pawns = (cp / 100).toFixed(1)
  return cp > 0 ? `+${pawns}` : pawns
}

export function pvToSan(fen: string, uciMoves: string[], maxPlies = 10): string[] {
  const chess = new Chess(fen)
  const sans: string[] = []
  for (const uci of uciMoves.slice(0, maxPlies)) {
    const from = uci.slice(0, 2)
    const to = uci.slice(2, 4)
    const promotion = uci.length > 4 ? uci[4] : undefined
    const move = chess.move({ from, to, promotion })
    sans.push(move.san)
  }
  return sans
}

export async function loadExplore(fen: string, engine: ChessEngine): Promise<ExploreState> {
  await engine.setFullStrength()
  const analysis = await engine.analyze(fen, { depth: 14, multipv: 5 })
  const lines = analysis.lines.slice(0, 5).map((line) => {
    const uciMoves = line.pv.slice(0, 10)
    return {
      multipv: line.multipv,
      scoreLabel: formatScore(line),
      uciMoves,
      sanMoves: pvToSan(fen, uciMoves, 10),
    }
  })
  return { fen, lines, selected: 0, ply: 0 }
}

export function fenAtExplorePly(state: ExploreState): string {
  const line = state.lines[state.selected]
  if (!line || state.ply <= 0) return state.fen
  const chess = new Chess(state.fen)
  for (const uci of line.uciMoves.slice(0, state.ply)) {
    chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    })
  }
  return chess.fen()
}

export function stepExplore(state: ExploreState, delta: number): ExploreState {
  const line = state.lines[state.selected]
  const max = line?.uciMoves.length ?? 0
  return { ...state, ply: Math.max(0, Math.min(max, state.ply + delta)) }
}

/** Show the board right after move `ply` (1-based) of the given line. */
export function jumpExplore(state: ExploreState, index: number, ply: number): ExploreState {
  return stepExplore(selectExploreLine(state, index), ply)
}

export function selectExploreLine(state: ExploreState, index: number): ExploreState {
  const selected = Math.max(0, Math.min(state.lines.length - 1, index))
  return { ...state, selected, ply: 0 }
}
