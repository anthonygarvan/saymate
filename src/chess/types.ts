export type Side = 'white' | 'black'
export type SideChoice = Side | 'random'
export type PieceName = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king'

export const PIECE_FROM_SYMBOL = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
} as const

export const SYMBOL_FROM_PIECE: Record<PieceName, 'p' | 'n' | 'b' | 'r' | 'q' | 'k'> = {
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k',
}

export function opposite(side: Side): Side {
  return side === 'white' ? 'black' : 'white'
}

export function sideFromChess(color: 'w' | 'b'): Side {
  return color === 'w' ? 'white' : 'black'
}

export function chessFromSide(side: Side): 'w' | 'b' {
  return side === 'white' ? 'w' : 'b'
}

export function resolveSide(choice: SideChoice, random: () => number = Math.random): Side {
  if (choice === 'random') return random() < 0.5 ? 'white' : 'black'
  return choice
}
