import { ChessBoard } from './ChessBoard.tsx'
import type { Side } from '../chess/types.ts'

type Props = {
  fen: string
  orientation: Side
  onClose: () => void
}

export function BoardModal({ fen, orientation, onClose }: Props) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Board view">
      <div className="modal">
        <header>
          <h2>Board</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </header>
        <ChessBoard fen={fen} orientation={orientation} />
      </div>
    </div>
  )
}
