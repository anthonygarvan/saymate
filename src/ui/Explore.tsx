import { ChessBoard } from './ChessBoard.tsx'
import { fenAtExplorePly, jumpExplore, selectExploreLine, stepExplore, type ExploreState } from '../review/explore.ts'
import type { Side } from '../chess/types.ts'

type Props = {
  state: ExploreState | null
  orientation: Side
  onChange: (state: ExploreState) => void
  onBack: () => void
}

export function Explore({ state, orientation, onChange, onBack }: Props) {
  if (!state) {
    return (
      <main className="explore">
        <p>Loading lines…</p>
      </main>
    )
  }

  const line = state.lines[state.selected]

  return (
    <main className="explore">
      <header className="review-head">
        <h1>Explore</h1>
        <button type="button" onClick={onBack}>
          Back
        </button>
      </header>
      <ChessBoard fen={fenAtExplorePly(state)} orientation={orientation} />
      <div className="play-actions">
        <button type="button" onClick={() => onChange(stepExplore(state, -1))} disabled={state.ply === 0}>
          Previous
        </button>
        <button
          type="button"
          onClick={() => onChange(stepExplore(state, 1))}
          disabled={!line || state.ply >= line.uciMoves.length}
        >
          Next
        </button>
      </div>
      <ol className="explore-lines">
        {state.lines.map((entry, index) => (
          <li key={entry.multipv} className={index === state.selected ? 'selected' : ''}>
            <button
              type="button"
              className="line-score"
              aria-label={`Line ${entry.multipv}, score ${entry.scoreLabel}`}
              onClick={() => onChange(selectExploreLine(state, index))}
            >
              {entry.multipv}. {entry.scoreLabel}
            </button>
            {entry.sanMoves.map((san, move) => (
              <button
                key={move}
                type="button"
                className="line-move"
                aria-current={index === state.selected && state.ply === move + 1 ? 'step' : undefined}
                onClick={() => onChange(jumpExplore(state, index, move + 1))}
              >
                {san}
              </button>
            ))}
          </li>
        ))}
      </ol>
    </main>
  )
}
