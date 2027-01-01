import type { ChessGame } from '../chess/game.ts'
import { PIECE_FROM_SYMBOL } from '../chess/types.ts'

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
  'check',
  'checkmate',
  'whose turn',
  'castles kingside',
  'castles queenside',
]

const WORDS = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'takes', 'to', 'castle']

/** Phrases Chrome can bias toward: commands, chess words, and the legal moves. */
export function speechPhrases(game: ChessGame): PhraseHint[] {
  const hints: PhraseHint[] = [
    ...COMMANDS.map((phrase) => ({ phrase, boost: 2.5 })),
    ...WORDS.map((phrase) => ({ phrase, boost: 2 })),
  ]
  for (const move of game.legalMoves()) {
    const piece = PIECE_FROM_SYMBOL[move.piece]
    const verb = move.captured ? 'takes' : 'to'
    hints.push({ phrase: `${move.from} ${verb} ${move.to}`, boost: 3 })
    hints.push({ phrase: `${piece} ${move.from} ${verb} ${move.to}`, boost: 3.5 })
    hints.push({ phrase: `${piece} ${verb} ${move.to}`, boost: 3 })
  }
  return hints
}
