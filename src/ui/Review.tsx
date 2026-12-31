import type { GameReview } from '../review/analyzeGame.ts'
import type { ReviewedMove } from '../review/accuracy.ts'
import { MOVE_LABELS } from '../review/classify.ts'

type Props = {
  review: GameReview | null
  loading: boolean
  onExplore: (move: ReviewedMove) => void
  onMenu: () => void
}

export function Review({ review, loading, onExplore, onMenu }: Props) {
  if (loading || !review) {
    return (
      <main className="review">
        <h1>Review</h1>
        <p>Analyzing the game…</p>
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
              <th>{label}</th>
              <td>{summary.humanCounts[label]}</td>
              <td>{summary.botCounts[label]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ol className="review-moves">
        {moves.map((move) => (
          <li key={move.ply}>
            <button type="button" onClick={() => onExplore(move)}>
              <span>
                {move.ply}. {move.san}
              </span>
              <span className={`label ${move.label.toLowerCase()}`}>{move.label}</span>
            </button>
          </li>
        ))}
      </ol>
    </main>
  )
}
