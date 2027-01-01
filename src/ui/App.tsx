import { useCallback, useMemo, useState } from 'react'
import { ChessGame } from '../chess/game.ts'
import { productionDeps, type AppDeps } from '../deps.ts'
import { loadGames, saveGame, type SavedGame } from '../game/history.ts'
import { isRandomTestGame } from '../game/query.ts'
import { DEFAULT_SETTINGS, startSide, type GameSettings } from '../game/settings.ts'
import type { GameSession } from '../game/session.ts'
import { analyzeGame, type GameReview, type ReviewProgress } from '../review/analyzeGame.ts'
import { loadExplore, type ExploreState } from '../review/explore.ts'
import type { ReviewedMove } from '../review/accuracy.ts'
import type { Side } from '../chess/types.ts'
import { Explore } from './Explore.tsx'
import { Menu } from './Menu.tsx'
import { Play } from './Play.tsx'
import { PreviousGames } from './PreviousGames.tsx'
import { Review } from './Review.tsx'

type Screen = 'menu' | 'play' | 'review' | 'explore' | 'history'

/** The game on the board now: new, or picked up from Previous Games. */
type ActiveGame = Pick<SavedGame, 'id' | 'startedAt' | 'human' | 'rating' | 'autoPlay' | 'moves'>

function newGame(settings: GameSettings, autoPlay: boolean): ActiveGame {
  const startedAt = Date.now()
  return {
    id: String(startedAt),
    startedAt,
    human: startSide(settings),
    rating: settings.rating,
    autoPlay,
    moves: [],
  }
}

type Props = {
  deps?: AppDeps
}

export default function App({ deps = productionDeps() }: Props) {
  const engine = useMemo(() => deps.createEngine(), [deps])
  const [screen, setScreen] = useState<Screen>('menu')
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS)
  const [active, setActive] = useState<ActiveGame | null>(null)
  const [reviewSide, setReviewSide] = useState<Side>('white')
  const [review, setReview] = useState<GameReview | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [reviewProgress, setReviewProgress] = useState<ReviewProgress | null>(null)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [explore, setExplore] = useState<ExploreState | null>(null)
  const [exploreMove, setExploreMove] = useState<ReviewedMove | null>(null)
  const autoPlay = typeof window !== 'undefined' && isRandomTestGame(window.location.search)

  const startGame = () => {
    setActive(newGame(settings, autoPlay))
    setScreen('play')
  }

  const resumeGame = (game: SavedGame) => {
    setActive(game)
    setScreen('play')
  }

  const saveProgress = useCallback(
    (session: GameSession) => {
      if (!active || session.game.history.length === 0) return
      // Asking for a new game by voice leaves this one unfinished, so it can be resumed.
      const finished = session.phase === 'ended' && session.resultText !== 'new-game'
      saveGame({
        id: active.id,
        startedAt: active.startedAt,
        updatedAt: Date.now(),
        human: active.human,
        rating: active.rating,
        autoPlay: active.autoPlay,
        moves: session.game.history.map((move) => move.uci),
        finished,
        resultText: finished ? session.resultText : '',
      })
    },
    [active],
  )

  const openReview = async (game: ChessGame, human: Side) => {
    setReview(null)
    setReviewSide(human)
    setScreen('review')
    setReviewing(true)
    setReviewError(null)
    setReviewProgress({ done: 0, total: game.history.length + 1 })
    try {
      const next = await analyzeGame(game, engine, human, setReviewProgress)
      setReview(next)
    } catch {
      setReviewError('Could not analyze this game.')
    } finally {
      setReviewing(false)
    }
  }

  const reviewSavedGame = (saved: SavedGame) => {
    const game = new ChessGame()
    for (const uci of saved.moves) game.applyUci(uci)
    void openReview(game, saved.human)
  }

  const openExplore = async (move: ReviewedMove) => {
    setScreen('explore')
    setExplore(null)
    setExploreMove(move)
    const state = await loadExplore(move.fenBefore, engine, move.uci)
    setExplore(state)
  }

  if (screen === 'play' && active) {
    return (
      <Play
        engine={engine}
        speaker={deps.speaker}
        human={active.human}
        rating={active.rating}
        autoPlay={active.autoPlay}
        moves={active.moves}
        onProgress={saveProgress}
        onEnded={(ended) => {
          if (ended.resultText === 'new-game') setScreen('menu')
          else void openReview(ended.game, ended.human)
        }}
        onNewGame={() => setScreen('menu')}
        onQuit={() => setScreen('menu')}
      />
    )
  }

  if (screen === 'review') {
    return (
      <Review
        review={review}
        loading={reviewing}
        progress={reviewProgress}
        error={reviewError}
        onExplore={(move) => {
          void openExplore(move)
        }}
        onMenu={() => setScreen('menu')}
      />
    )
  }

  if (screen === 'explore') {
    return (
      <Explore
        state={explore}
        orientation={reviewSide}
        title={
          exploreMove
            ? `Explain ${exploreMove.side === 'white' ? 'White' : 'Black'} ${exploreMove.san}`
            : 'Explain'
        }
        playedLabel={exploreMove && exploreMove.side === reviewSide ? 'YOUR MOVE' : 'BOT MOVE'}
        onChange={setExplore}
        onBack={() => setScreen('review')}
      />
    )
  }

  if (screen === 'history') {
    return (
      <PreviousGames
        games={loadGames()}
        onResume={resumeGame}
        onReview={reviewSavedGame}
        onBack={() => setScreen('menu')}
      />
    )
  }

  return (
    <Menu
      settings={settings}
      onChange={setSettings}
      onStart={startGame}
      onPreviousGames={() => setScreen('history')}
      autoPlay={autoPlay}
    />
  )
}
