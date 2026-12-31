import type { Side } from '../chess/types.ts'

const GLYPH: Record<string, string> = {
  wp: '♙',
  wn: '♘',
  wb: '♗',
  wr: '♖',
  wq: '♕',
  wk: '♔',
  bp: '♟',
  bn: '♞',
  bb: '♝',
  br: '♜',
  bq: '♛',
  bk: '♚',
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1']

type Props = {
  fen: string
  orientation?: Side
}

export function ChessBoard({ fen, orientation = 'white' }: Props) {
  const game = fenToBoard(fen)
  const rows = orientation === 'white' ? game : [...game].reverse().map((row) => [...row].reverse())
  const files = orientation === 'white' ? FILES : [...FILES].reverse()
  const ranks = orientation === 'white' ? RANKS : [...RANKS].reverse()

  return (
    <div className="board-frame">
      <div className="board-ranks" aria-hidden="true">
        {ranks.map((rank) => (
          <span key={rank}>{rank}</span>
        ))}
      </div>
      <div className="board" role="img" aria-label="Chess board">
        {rows.map((row, rank) =>
          row.map((cell, file) => {
            const dark = (rank + file) % 2 === 1
            return (
              <div key={`${rank}-${file}`} className={dark ? 'square dark' : 'square light'}>
                {cell ? GLYPH[cell] : ''}
              </div>
            )
          }),
        )}
      </div>
      <div className="board-files" aria-hidden="true">
        {files.map((file) => (
          <span key={file}>{file}</span>
        ))}
      </div>
    </div>
  )
}

function fenToBoard(fen: string): string[][] {
  const placement = fen.split(' ')[0] ?? ''
  return placement.split('/').map((rank) => {
    const cells: string[] = []
    for (const char of rank) {
      if (/\d/.test(char)) {
        for (let i = 0; i < Number(char); i++) cells.push('')
      } else {
        const color = char === char.toUpperCase() ? 'w' : 'b'
        cells.push(`${color}${char.toLowerCase()}`)
      }
    }
    return cells
  })
}
