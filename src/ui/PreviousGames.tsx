import { rollingElo, type SavedGame } from '../game/history.ts'

type Props = {
  games: SavedGame[]
  onResume: (game: SavedGame) => void
  onReview: (game: SavedGame) => void
  onBack: () => void
}

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function PreviousGames({ games, onResume, onReview, onBack }: Props) {
  return (
    <main className="history">
      <header className="review-head">
        <div>
          <h1>Previous Games</h1>
          <p className="history-rating" data-testid="player-rating">
            Your Rating: {rollingElo(games)}
          </p>
        </div>
        <button type="button" onClick={onBack}>
          Back
        </button>
      </header>
      {games.length === 0 ? (
        <p className="lede">No games yet. Your 20 most recent games will show up here.</p>
      ) : (
        <ol className="saved-games">
          {games.map((game) => {
            const side = game.autoPlay ? 'Auto play' : game.human === 'white' ? 'White' : 'Black'
            const when = DATE_FORMAT.format(game.updatedAt)
            return (
              <li key={game.id}>
                <div>
                  <strong>{when}</strong>
                  <span>
                    {side} · Rating {game.rating} · {game.moves.length} {game.moves.length === 1 ? 'move' : 'moves'}
                  </span>
                  <span>{game.finished ? game.resultText : 'Unfinished'}</span>
                </div>
                {game.finished ? (
                  <button type="button" aria-label={`Review game from ${when}`} onClick={() => onReview(game)}>
                    Review
                  </button>
                ) : (
                  <button
                    type="button"
                    className="resume"
                    aria-label={`Resume game from ${when}`}
                    onClick={() => onResume(game)}
                  >
                    Resume
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </main>
  )
}
