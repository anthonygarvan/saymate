import { Chess, type Move, type Square } from 'chess.js'
import { sideFromChess, type PieceName, type Side, SYMBOL_FROM_PIECE } from './types.ts'

export type PlayedMove = {
  san: string
  uci: string
  fenBefore: string
  fenAfter: string
  side: Side
  move: Move
}

export class ChessGame {
  private chess: Chess
  readonly history: PlayedMove[] = []

  constructor(fen?: string) {
    this.chess = fen ? new Chess(fen) : new Chess()
  }

  fen(): string {
    return this.chess.fen()
  }

  turn(): Side {
    return sideFromChess(this.chess.turn())
  }

  board() {
    return this.chess.board()
  }

  movesSan(): string[] {
    return this.history.map((entry) => entry.san)
  }

  inCheck(): boolean {
    return this.chess.isCheck()
  }

  isCheckmate(): boolean {
    return this.chess.isCheckmate()
  }

  isStalemate(): boolean {
    return this.chess.isStalemate()
  }

  isDraw(): boolean {
    return this.chess.isDraw()
  }

  isGameOver(): boolean {
    return this.chess.isGameOver()
  }

  legalMoves(): Move[] {
    return this.chess.moves({ verbose: true })
  }

  findMove(from: string, to: string, promotion?: PieceName): Move | undefined {
    const promo = promotion ? SYMBOL_FROM_PIECE[promotion] : undefined
    return this.legalMoves().find((move) => {
      if (move.from !== from || move.to !== to) return false
      if (promo) return move.promotion === promo
      return !move.promotion || move.promotion === 'q'
    })
  }

  applyUci(uci: string): PlayedMove {
    const from = uci.slice(0, 2)
    const to = uci.slice(2, 4)
    const promotion = uci.length > 4 ? uci[4] : undefined
    return this.apply({ from, to, promotion })
  }

  apply(input: { from: string; to: string; promotion?: string }): PlayedMove {
    const fenBefore = this.chess.fen()
    const move = this.chess.move({
      from: input.from,
      to: input.to,
      promotion: input.promotion,
    })
    const played: PlayedMove = {
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ''}`,
      fenBefore,
      fenAfter: this.chess.fen(),
      side: sideFromChess(move.color),
      move,
    }
    this.history.push(played)
    return played
  }

  pieceAt(square: string) {
    return this.chess.get(square as Square)
  }

  cloneAtPly(ply: number): ChessGame {
    const next = new ChessGame()
    for (const entry of this.history.slice(0, ply)) {
      next.applyUci(entry.uci)
    }
    return next
  }

  undo(): PlayedMove | undefined {
    const last = this.history.pop()
    if (!last) return undefined
    this.chess.undo()
    return last
  }
}

export function loadFen(fen: string): ChessGame {
  return new ChessGame(fen)
}

export function sideToMoveFromFen(fen: string): Side {
  const turn = fen.split(' ')[1]
  return turn === 'b' ? 'black' : 'white'
}
