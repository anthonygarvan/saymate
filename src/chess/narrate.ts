import type { Move } from 'chess.js'
import { PIECE_FROM_SYMBOL, type Side } from './types.ts'

const NATO_SPOKEN: Record<string, string> = {
  a: 'alpha',
  b: 'bravo',
  c: 'charlie',
  d: 'delta',
  e: 'echo',
  f: 'foxtrot',
  g: 'golf',
  h: 'hotel',
}

/** Spoken square with a NATO file name, such as echo 4. */
export function spokenSquare(square: string): string {
  const file = square[0] ?? ''
  const nato = NATO_SPOKEN[file]
  if (!nato) return square
  return `${nato} ${square.slice(1)}`
}

export function narrateMove(move: Move): string {
  const side = move.color === 'w' ? 'White' : 'Black'
  if (move.isKingsideCastle()) return `${side} castles kingside`
  if (move.isQueensideCastle()) return `${side} castles queenside`

  const piece = PIECE_FROM_SYMBOL[move.piece]
  const verb = move.isCapture() ? 'takes' : 'to'
  const promo = move.promotion ? ` ${PIECE_FROM_SYMBOL[move.promotion]}` : ''
  return `${side} moves ${piece} ${spokenSquare(move.from)} ${verb} ${spokenSquare(move.to)}${promo}`
}

export function narrateCheck(inCheck: boolean, mate: boolean): string {
  if (mate) return 'Checkmate'
  if (inCheck) return 'Check'
  return ''
}

export function narrateGameOver(options: {
  human: Side
  winner: Side | null
  reason: 'checkmate' | 'stalemate' | 'draw' | 'forfeit'
}): string {
  const { human, winner, reason } = options
  if (reason === 'forfeit') {
    return 'You forfeited. Good game. Whenever you want another, start a new game.'
  }
  if (reason === 'stalemate') {
    return 'Stalemate. A hard-fought draw. Good game.'
  }
  if (reason === 'draw') {
    return 'The game is a draw. Well played. Good game.'
  }
  if (winner === human) {
    return 'Checkmate. You win. That was a strong game. Well played.'
  }
  return 'Checkmate. I win this one. Good game. Review the moves whenever you are ready.'
}

export function statusSpeech(options: { inCheck: boolean; checkmate: boolean; turn: Side }): string {
  if (options.checkmate) return `Checkmate. ${options.turn === 'white' ? 'Black' : 'White'} wins.`
  if (options.inCheck) return `${options.turn === 'white' ? 'White' : 'Black'} is in check.`
  return 'No check on the board.'
}

export function turnSpeech(options: { turn: Side; human: Side; gameOver: boolean }): string {
  if (options.gameOver) return 'The game is over.'
  const side = options.turn === 'white' ? 'White' : 'Black'
  if (options.turn === options.human) return `It is your move. ${side} to play.`
  return `It is my move. ${side} to play.`
}
