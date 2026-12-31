import { Chess, type Move, type PieceSymbol } from 'chess.js'
import type { PlayedMove } from '../chess/game.ts'

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/** Smallest net loss, in pawns, that counts as a sacrifice: a piece for a pawn, or a rook for a minor piece. */
const SACRIFICE_THRESHOLD = 2

/** Material the side to move wins by capturing on `square`, if both sides keep recapturing with their cheapest piece. */
export function exchangeGain(chess: Chess, square: string): number {
  const captures = chess.moves({ verbose: true }).filter((move) => move.to === square && move.captured)
  if (captures.length === 0) return 0
  const cheapest = captures.reduce((best: Move, move) => (VALUE[move.piece] < VALUE[best.piece] ? move : best))
  const won = VALUE[chess.get(cheapest.to)!.type]
  chess.move({ from: cheapest.from, to: cheapest.to, promotion: cheapest.promotion })
  return Math.max(0, won - exchangeGain(chess, square))
}

/** Whether the moved piece was offered for clearly less than it is worth. */
export function isSacrifice(played: Pick<PlayedMove, 'fenAfter' | 'move'>): boolean {
  const { move } = played
  if (move.promotion) return false
  const taken = move.captured ? VALUE[move.captured] : 0
  return exchangeGain(new Chess(played.fenAfter), move.to) - taken >= SACRIFICE_THRESHOLD
}
