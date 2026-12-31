import { useMemo, useState } from 'react'
import { productionDeps, type AppDeps } from '../deps.ts'
import { DEFAULT_SETTINGS, startSide, type GameSettings } from '../game/settings.ts'
import type { GameSession } from '../game/session.ts'
import { analyzeGame, type GameReview } from '../review/analyzeGame.ts'
import { loadExplore, type ExploreState } from '../review/explore.ts'
import type { ReviewedMove } from '../review/accuracy.ts'
import type { Side } from '../chess/types.ts'
import { Explore } from './Explore.tsx'
import { Menu } from './Menu.tsx'
import { Play } from './Play.tsx'
import { Review } from './Review.tsx'

type Screen = 'menu' | 'play' | 'review' | 'explore'

type Props = {
  deps?: AppDeps
}

export default function App({ deps = productionDeps() }: Props) {
  const engine = useMemo(() => deps.createEngine(), [deps])
  const [screen, setScreen] = useState<Screen>('menu')
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS)
  const [human, setHuman] = useState<Side>('white')
  const [session, setSession] = useState<GameSession | null>(null)
  const [review, setReview] = useState<GameReview | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [explore, setExplore] = useState<ExploreState | null>(null)

  const startGame = () => {
    setHuman(startSide(settings))
    setReview(null)
    setExplore(null)
    setScreen('play')
  }

  const handleEnded = async (ended: GameSession) => {
    if (ended.resultText === 'new-game') {
      setScreen('menu')
      return
    }
    setSession(ended)
    setScreen('review')
    setReviewing(true)
    const next = await analyzeGame(ended.game, engine, ended.human)
    setReview(next)
    setReviewing(false)
  }

  const openExplore = async (move: ReviewedMove) => {
    setScreen('explore')
    setExplore(null)
    const state = await loadExplore(move.fenBefore, engine)
    setExplore(state)
  }

  if (screen === 'play') {
    return (
      <Play
        engine={engine}
        speaker={deps.speaker}
        human={human}
        rating={settings.rating}
        onEnded={(ended) => {
          void handleEnded(ended)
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
        orientation={session?.human ?? human}
        onChange={setExplore}
        onBack={() => setScreen('review')}
      />
    )
  }

  return <Menu settings={settings} onChange={setSettings} onStart={startGame} />
}
