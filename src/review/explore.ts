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
  /** The move that was played, with the engine continuation from there. */
  played?: ExploreLine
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

function lineFromPv(fen: string, multipv: number, scoreLabel: string, pv: string[]): ExploreLine {
  const uciMoves = pv.slice(0, 10)
  return {
    multipv,
    scoreLabel,
    uciMoves,
    sanMoves: pvToSan(fen, uciMoves, 10),
  }
}

async function playedContinuation(fen: string, playedUci: string, engine: ChessEngine): Promise<ExploreLine> {
  const chess = new Chess(fen)
  chess.move({
    from: playedUci.slice(0, 2),
    to: playedUci.slice(2, 4),
    promotion: playedUci.length > 4 ? playedUci[4] : undefined,
  })
  if (chess.isGameOver()) return lineFromPv(fen, 0, '', [playedUci])
  const analysis = await engine.analyze(chess.fen(), { depth: 14, multipv: 1 })
  const follow = analysis.lines[0]?.pv ?? (analysis.bestMove ? [analysis.bestMove] : [])
  const score = analysis.lines[0] ? formatScore(analysis.lines[0]) : ''
  return lineFromPv(fen, 0, score, [playedUci, ...follow])
}

export async function loadExplore(fen: string, engine: ChessEngine, playedUci?: string): Promise<ExploreState> {
  await engine.setFullStrength()
  const analysis = await engine.analyze(fen, { depth: 14, multipv: 5 })
  const lines = analysis.lines.slice(0, 5).map((line) => lineFromPv(fen, line.multipv, formatScore(line), line.pv))
  const played = playedUci ? await playedContinuation(fen, playedUci, engine) : undefined
  return {
    fen,
    lines,
    selected: played ? -1 : 0,
    ply: played ? Math.min(1, played.uciMoves.length) : 0,
    played,
  }
}

export function activeExploreLine(state: ExploreState): ExploreLine | undefined {
  if (state.selected < 0) return state.played
  return state.lines[state.selected]
}

export function fenAtExplorePly(state: ExploreState): string {
  const line = activeExploreLine(state)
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
  const max = activeExploreLine(state)?.uciMoves.length ?? 0
  return { ...state, ply: Math.max(0, Math.min(max, state.ply + delta)) }
}

/** Show the board right after move `ply` (1-based) of the given line. Use -1 for the played move. */
export function jumpExplore(state: ExploreState, index: number, ply: number): ExploreState {
  return stepExplore(selectExploreLine(state, index), ply)
}

export function selectExploreLine(state: ExploreState, index: number): ExploreState {
  if (index < 0 && state.played) return { ...state, selected: -1, ply: 0 }
  const selected = Math.max(0, Math.min(state.lines.length - 1, index))
  return { ...state, selected, ply: 0 }
}
