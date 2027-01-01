import type { ChessGame } from '../chess/game.ts'
import { spokenSquare } from '../chess/narrate.ts'
import { SYMBOL_FROM_PIECE, type PieceName, type Side } from '../chess/types.ts'
import { normalizeTranscript } from './normalize.ts'

export type VoiceCommand =
  | { type: 'repeat' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'new-game' }
  | { type: 'forfeit' }
  | { type: 'undo' }
  | { type: 'check' }
  | { type: 'checkmate' }
  | { type: 'whose-turn' }
  | {
      type: 'move'
      side?: Side
      piece?: PieceName
      from: string
      to: string
      promotion?: PieceName
      castle?: 'kingside' | 'queenside'
    }

export type ParseResult =
  | { ok: true; command: VoiceCommand; normalized: string }
  | { ok: false; reason: string; normalized: string }

export function parseCommand(raw: string): ParseResult {
  const normalized = normalizeTranscript(raw)
  if (!normalized) return { ok: false, reason: 'I did not catch that.', normalized }

  if (/\b(start a new game|new game)\b/.test(normalized)) {
    return { ok: true, command: { type: 'new-game' }, normalized }
  }
  if (/\b(forfeit|resign|i resign)\b/.test(normalized)) {
    return { ok: true, command: { type: 'forfeit' }, normalized }
  }
  if (/\bpause game\b/.test(normalized) || normalized === 'pause') {
    return { ok: true, command: { type: 'pause' }, normalized }
  }
  if (/\bresume game\b/.test(normalized) || normalized === 'resume') {
    return { ok: true, command: { type: 'resume' }, normalized }
  }
  if (/\brepeat\b/.test(normalized)) {
    return { ok: true, command: { type: 'repeat' }, normalized }
  }
  if (/\bundo(?: my)? last moves?\b/.test(normalized)) {
    return { ok: true, command: { type: 'undo' }, normalized }
  }
  if (
    /\bwhose (moves?|turn)\b/.test(normalized) ||
    /\bwho s (moves?|turn)\b/.test(normalized) ||
    /\bwhos (moves?|turn)\b/.test(normalized) ||
    /\bwho(?: is)? to moves?\b/.test(normalized)
  ) {
    return { ok: true, command: { type: 'whose-turn' }, normalized }
  }

  const castle = parseCastle(normalized)
  if (castle) return { ok: true, command: castle, normalized }

  const move = parseMove(normalized)
  if (move) return { ok: true, command: move, normalized }

  if (/\bcheckmate\b/.test(normalized)) {
    return { ok: true, command: { type: 'checkmate' }, normalized }
  }
  if (/\bcheck\b/.test(normalized)) {
    return { ok: true, command: { type: 'check' }, normalized }
  }

  return { ok: false, reason: 'I did not understand that command.', normalized }
}

function parseCastle(normalized: string): VoiceCommand | null {
  const match = normalized.match(/\b(?:(white|black)\s+)?castles\s+(kingside|queenside)\b/)
  if (!match) return null
  const side = match[1] as Side | undefined
  const wing = match[2] as 'kingside' | 'queenside'
  return {
    type: 'move',
    side,
    from: '',
    to: '',
    castle: wing,
  }
}

function parseMove(normalized: string): VoiceCommand | null {
  const fromTo = normalized.match(
    /\b(?:(white|black)\s+)?(?:moves\s+)?(?:(pawn|knight|bishop|rook|queen|king)\s+)?([a-h][1-8])\s+(?:(?:to|takes)\s+)?([a-h][1-8])(?:\s+(queen|rook|bishop|knight))?\b/,
  )
  if (fromTo) {
    return {
      type: 'move',
      side: fromTo[1] as Side | undefined,
      piece: fromTo[2] as PieceName | undefined,
      from: fromTo[3]!,
      to: fromTo[4]!,
      promotion: fromTo[5] as PieceName | undefined,
    }
  }

  const destination = normalized.match(
    /\b(?:(white|black)\s+)?(?:moves\s+)?(pawn|knight|bishop|rook|queen|king)\s+(?:(?:to|takes|on)\s+)?([a-h][1-8])(?:\s+(queen|rook|bishop|knight))?\b/,
  )
  if (!destination) return null
  return {
    type: 'move',
    side: destination[1] as Side | undefined,
    piece: destination[2] as PieceName,
    from: '',
    to: destination[3]!,
    promotion: destination[4] as PieceName | undefined,
  }
}

export function resolveMove(game: ChessGame, command: Extract<VoiceCommand, { type: 'move' }>) {
  const turn = game.turn()
  if (command.side && command.side !== turn) {
    return { ok: false as const, reason: `It is ${turn}'s turn.` }
  }

  if (command.castle) {
    const target = game.legalMoves().find((move) =>
      command.castle === 'kingside' ? move.isKingsideCastle() : move.isQueensideCastle(),
    )
    if (!target) return { ok: false as const, reason: 'Castling is not legal right now.' }
    return { ok: true as const, move: target }
  }

  const names: Record<string, PieceName> = {
    p: 'pawn',
    n: 'knight',
    b: 'bishop',
    r: 'rook',
    q: 'queen',
    k: 'king',
  }

  if (!command.from) {
    const matches = game.legalMoves().filter((move) => {
      if (move.to !== command.to) return false
      if (command.piece && names[move.piece] !== command.piece) return false
      if (command.promotion) return move.promotion === SYMBOL_FROM_PIECE[command.promotion]
      return !move.promotion || move.promotion === 'q'
    })
    if (matches.length === 1) return { ok: true as const, move: matches[0]! }
    if (matches.length === 0) {
      return {
        ok: false as const,
        reason: command.piece
          ? `No ${command.piece} can move to ${spokenSquare(command.to)}.`
          : `That move is not legal: ${spokenSquare(command.to)}.`,
      }
    }
    return {
      ok: false as const,
      reason: `More than one ${command.piece ?? 'piece'} can move to ${spokenSquare(command.to)}. Say the starting square with a NATO file, such as echo two.`,
    }
  }

  const found = game.findMove(command.from, command.to, command.promotion)
  if (!found) {
    return {
      ok: false as const,
      reason: `That move is not legal: ${spokenSquare(command.from)} to ${spokenSquare(command.to)}.`,
    }
  }
  if (command.piece) {
    const actual = found.piece
    const expected = command.piece
    if (expected && names[actual] !== expected) {
      return { ok: false as const, reason: `There is no ${expected} on ${spokenSquare(command.from)}.` }
    }
  }
  return { ok: true as const, move: found }
}
