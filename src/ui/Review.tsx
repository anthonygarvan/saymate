import type { GameReview, ReviewProgress } from '../review/analyzeGame.ts'
import type { ReviewedMove } from '../review/accuracy.ts'
import { MOVE_LABELS } from '../review/classify.ts'
import { LabelIcon } from './LabelIcon.tsx'

type Props = {
  review: GameReview | null
  loading: boolean
  progress?: ReviewProgress | null
  error?: string | null
  onExplore: (move: ReviewedMove) => void
  onMenu: () => void
}

export function Review({ review, loading, progress, error, onExplore, onMenu }: Props) {
  if (loading || !review) {
    return (
      <main className="review">
        <h1>Review</h1>
        {error ? (
          <>
            <p>{error}</p>
            <button type="button" onClick={onMenu}>
              Menu
            </button>
          </>
        ) : (
          <p>
            Analyzing the game…
            {progress ? ` ${progress.done}/${progress.total}` : ''}
          </p>
        )}
      </main>
    )
  }

  const { summary, moves } = review

  return (
    <main className="review">
      <header className="review-head">
        <h1>Review</h1>
        <button type="button" onClick={onMenu}>
          Menu
        </button>
      </header>

      <table className="summary" data-testid="accuracy-table">
        <thead>
          <tr>
            <th></th>
            <th>Human</th>
            <th>Bot</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Accuracy</th>
            <td>{summary.humanAccuracy.toFixed(1)}%</td>
            <td>{summary.botAccuracy.toFixed(1)}%</td>
          </tr>
          {MOVE_LABELS.map((label) => (
            <tr key={label}>
              <th>
                <span className="label">
                  <LabelIcon label={label} />
                  {label}
                </span>
              </th>
              <td>{summary.humanCounts[label]}</td>
              <td>{summary.botCounts[label]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ol className="review-moves">
        {moves.map((move) => (
          <li key={move.ply}>
            <button
              type="button"
              aria-label={`${move.side === 'white' ? 'White' : 'Black'} ${move.san}, ${move.label}`}
              onClick={() => onExplore(move)}
            >
              <span className="move-id">
                <span className={`side-dot ${move.side}`} aria-hidden="true" />
                {move.ply}. {move.san}
              </span>
              <span className="label">
                {move.label}
                <LabelIcon label={move.label} />
              </span>
            </button>
          </li>
        ))}
      </ol>
    </main>
  )
}
