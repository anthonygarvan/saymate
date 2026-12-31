import { bumpRating, MAX_RATING, MIN_RATING, type GameSettings } from '../game/settings.ts'
import type { SideChoice } from '../chess/types.ts'
import { speechRecognitionSupported } from '../voice/listen.ts'

type Props = {
  settings: GameSettings
  onChange: (settings: GameSettings) => void
  onStart: () => void
}

export function Menu({ settings, onChange, onStart }: Props) {
  const speechOk = speechRecognitionSupported()

  return (
    <main className="menu">
      <p className="eyebrow">Audio chess</p>
      <h1>Chessbot</h1>
      <p className="lede">Speak your moves on a physical board. I answer out loud.</p>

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
          <option value="white">Play as White</option>
          <option value="black">Play as Black</option>
          <option value="random">Randomize Side</option>
        </select>
      </label>

      {!speechOk && (
        <p className="warn" role="status">
          Speech recognition is unavailable in this browser. Use Chrome, Edge, or Firefox and allow the microphone.
        </p>
      )}

      <div className="footer">
        <button type="button" className="cta" onClick={onStart}>
          Start Game
        </button>
      </div>
    </main>
  )
}
