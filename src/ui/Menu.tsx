import { bumpRating, MAX_RATING, MIN_RATING, type GameSettings } from '../game/settings.ts'
import type { SideChoice } from '../chess/types.ts'
import { speechRecognitionSupported } from '../voice/listen.ts'

type Props = {
  settings: GameSettings
  onChange: (settings: GameSettings) => void
  onStart: () => void
  onPreviousGames: () => void
  autoPlay?: boolean
}

export function Menu({ settings, onChange, onStart, onPreviousGames, autoPlay = false }: Props) {
  const speechOk = speechRecognitionSupported()

  return (
    <main className="menu">
      <h1>Saymate</h1>
      <p className="lede">Audio-first chessbot for distraction free play on IRL boards.</p>

      <div className="field">
        <span>Rating</span>
        <div className="stepper">
          <button
            type="button"
            aria-label="Decrease rating"
            disabled={settings.rating <= MIN_RATING}
            onClick={() => onChange({ ...settings, rating: bumpRating(settings.rating, -1) })}
          >
            −
          </button>
          <strong data-testid="rating-value">{settings.rating}</strong>
          <button
            type="button"
            aria-label="Increase rating"
            disabled={settings.rating >= MAX_RATING}
            onClick={() => onChange({ ...settings, rating: bumpRating(settings.rating, 1) })}
          >
            +
          </button>
        </div>
      </div>

      <label className="field">
        Side
        <select
          aria-label="Side"
          value={settings.sideChoice}
          onChange={(event) => onChange({ ...settings, sideChoice: event.target.value as SideChoice })}
        >
          <option value="random">Play as random side</option>
          <option value="white">Play as White</option>
          <option value="black">Play as Black</option>
        </select>
      </label>

      {!speechOk && !autoPlay && (
        <p className="warn" role="status">
          Local speech recognition is unavailable in this browser. Use Chrome, Edge, or Firefox and allow the microphone.
        </p>
      )}

      <div className="footer">
        <button type="button" className="cta outline" onClick={onPreviousGames}>
          Previous Games
        </button>
        <button type="button" className="cta" onClick={onStart}>
          Start Game
        </button>
      </div>
    </main>
  )
}
