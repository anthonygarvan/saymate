import type { ChessGame } from '../chess/game.ts'
import { PIECE_FROM_SYMBOL } from '../chess/types.ts'
import { spokenVariants } from './voskGrammar.ts'

export type PhraseHint = {
  phrase: string
  boost: number
}

const COMMANDS = [
  'repeat',
  'pause game',
  'resume game',
  'start a new game',
  'forfeit',
  'undo last move',
  'undo my last move',
  'check',
  'checkmate',
  'whose turn',
  'castles kingside',
  'castles queenside',
]

const WORDS = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'takes', 'to', 'castle']

/** Phrases used to bias recognition toward commands, chess words, and legal moves. */
export function speechPhrases(game: ChessGame): PhraseHint[] {
  const hints: PhraseHint[] = [
    ...COMMANDS.map((phrase) => ({ phrase, boost: 2.5 })),
    ...WORDS.map((phrase) => ({ phrase, boost: 2 })),
  ]
  for (const move of game.legalMoves()) {
    const piece = PIECE_FROM_SYMBOL[move.piece]
    const verb = move.captured ? 'takes' : 'to'
    addMoveHint(hints, `${move.from} ${verb} ${move.to}`, 3)
    addMoveHint(hints, `${piece} ${move.from} ${verb} ${move.to}`, 3.5)
    addMoveHint(hints, `${piece} ${verb} ${move.to}`, 3)
  }
  return hints
}

function addMoveHint(hints: PhraseHint[], phrase: string, boost: number): void {
  hints.push({ phrase, boost })
  for (const variant of spokenVariants(phrase)) {
    hints.push({ phrase: variant, boost })
  }
}
