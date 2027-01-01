import type { Move } from 'chess.js'
import type { ChessGame } from '../chess/game.ts'
import { SYMBOL_FROM_PIECE, type PieceName } from '../chess/types.ts'
import { joinSpokenSquares, squaresSoundAlike } from './homophones.ts'
import { normalizeTranscript } from './normalize.ts'
import { resolveMove, type VoiceCommand } from './parseCommand.ts'

export type MoveCommand = Extract<VoiceCommand, { type: 'move' }>

export type InterpretResult =
  | { ok: true; move: Move; repaired: boolean }
  | { ok: false; reason: string }

const PIECE_NAMES: Record<string, PieceName> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

const AMBIGUOUS = 'I heard more than one legal move. Say it again.'

export function interpretMove(game: ChessGame, command: MoveCommand): InterpretResult {
  const exact = resolveMove(game, command)
  if (exact.ok) return { ok: true, move: exact.move, repaired: false }
  if (command.castle || (command.side && command.side !== game.turn())) return exact
  if (/starting square/.test(exact.reason)) return exact

  const repaired = repairByHomophones(game, command)
  return repaired ?? exact
}

export function recoverHeardMove(game: ChessGame, raw: string): InterpretResult | null {
  const command = lenientMove(raw)
  if (!command) return null
  return interpretMove(game, command)
}

function repairByHomophones(game: ChessGame, command: MoveCommand): InterpretResult | null {
  const legal = game.legalMoves().filter((move) => moveFits(move, command))
  if (command.from && command.to) {
    const keepFrom = legal.filter((move) => move.from === command.from && squaresSoundAlike(command.to, move.to))
    const fromHit = pickUnique(keepFrom)
    if (fromHit) return fromHit

    const keepTo = legal.filter((move) => move.to === command.to && squaresSoundAlike(command.from, move.from))
    const toHit = pickUnique(keepTo)
    if (toHit) return toHit

    return pickUnique(
      legal.filter(
        (move) => squaresSoundAlike(command.from, move.from) && squaresSoundAlike(command.to, move.to),
      ),
    )
  }

  if (!command.to) return null
  return pickUnique(legal.filter((move) => squaresSoundAlike(command.to, move.to)))
}

function moveFits(move: Move, command: MoveCommand): boolean {
  if (command.piece && PIECE_NAMES[move.piece] !== command.piece) return false
  if (command.promotion) return move.promotion === SYMBOL_FROM_PIECE[command.promotion]
  return !move.promotion || move.promotion === 'q'
}

function pickUnique(moves: Move[]): InterpretResult | null {
  if (moves.length === 1) return { ok: true, move: moves[0]!, repaired: true }
  if (moves.length > 1) return { ok: false, reason: AMBIGUOUS }
  return null
}

function lenientMove(raw: string): MoveCommand | null {
  const normalized = joinSpokenSquares(normalizeTranscript(raw))
  if (!normalized) return null

  const fromTo = normalized.match(
    /\b(?:(white|black)\s+)?(?:moves\s+)?(?:(pawn|knight|bishop|rook|queen|king)\s+)?([a-z][1-8])\s+(?:(?:to|takes)\s+)?([a-z][1-8])(?:\s+(queen|rook|bishop|knight))?\b/,
  )
  if (fromTo) {
    return {
      type: 'move',
      side: fromTo[1] as MoveCommand['side'],
      piece: fromTo[2] as PieceName | undefined,
      from: fromTo[3]!,
      to: fromTo[4]!,
      promotion: fromTo[5] as PieceName | undefined,
    }
  }

  const destination = normalized.match(
    /\b(?:(white|black)\s+)?(?:moves\s+)?(pawn|knight|bishop|rook|queen|king)\s+(?:(?:to|takes|on)\s+)?([a-z][1-8])(?:\s+(queen|rook|bishop|knight))?\b/,
  )
  if (!destination) return null
  return {
    type: 'move',
    side: destination[1] as MoveCommand['side'],
    piece: destination[2] as PieceName,
    from: '',
    to: destination[3]!,
    promotion: destination[4] as PieceName | undefined,
  }
}
