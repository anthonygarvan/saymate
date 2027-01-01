import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const voskUi = vi.hoisted(() => ({
  ready: true,
  prepare: async (_onProgress?: (progress: { loaded: number; total: number | null }) => void) => undefined as void,
}))

vi.mock('../voice/voskListen.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../voice/voskListen.ts')>()
  return {
    ...actual,
    isVoskReady: () => voskUi.ready,
    prepareVosk: (onProgress?: (progress: { loaded: number; total: number | null }) => void) => voskUi.prepare(onProgress),
    createVoskListener: () => ({
      listening: false,
      start() {},
      stop() {},
      pause() {},
      resume() {},
      setPhrases() {},
    }),
  }
})

import App from './App.tsx'
import { BoardModal } from './BoardModal.tsx'
import { ChessBoard } from './ChessBoard.tsx'
import { Explore } from './Explore.tsx'
import { Menu } from './Menu.tsx'
import { Play } from './Play.tsx'
import { Review } from './Review.tsx'
import { createFakeEngine } from '../engine/fakeEngine.ts'
import { silentSpeaker } from '../test/speaker.ts'
import { loadGames, saveGame } from '../game/history.ts'
import { DEFAULT_SETTINGS } from '../game/settings.ts'
import type { GameReview } from '../review/analyzeGame.ts'
import { MOVE_LABELS } from '../review/classify.ts'

beforeEach(() => {
  window.localStorage.clear()
  voskUi.ready = true
  voskUi.prepare = async () => undefined
})

describe('Menu', () => {
  it('changes rating and side, then starts', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const onStart = vi.fn()
    render(<Menu settings={DEFAULT_SETTINGS} onChange={onChange} onStart={onStart} onPreviousGames={() => undefined} />)
    expect(screen.getByRole('heading', { name: 'Saymate' })).toBeInTheDocument()
    expect(screen.getByText('Audio-first chessbot for distraction free play on IRL boards.')).toBeInTheDocument()
    expect(screen.getByLabelText('Side')).toHaveValue('random')
    expect(screen.getByRole('option', { name: 'Play as random side' })).toBeInTheDocument()
    await user.click(screen.getByLabelText('Increase rating'))
    expect(onChange).toHaveBeenCalled()
    await user.selectOptions(screen.getByLabelText('Side'), 'black')
    await user.click(screen.getByRole('button', { name: 'Start Game' }))
    expect(onStart).toHaveBeenCalled()
  })

  it('warns when speech is missing', () => {
    vi.stubGlobal('Worker', undefined)
    render(<Menu settings={{ rating: 500, sideChoice: 'white' }} onChange={() => undefined} onStart={() => undefined} onPreviousGames={() => undefined} />)
    expect(screen.getByRole('status')).toHaveTextContent(/speech recognition/i)
    vi.unstubAllGlobals()
  })
})

describe('board and review widgets', () => {
  it('renders a board, modal, review table, and explore controls', async () => {
    const user = userEvent.setup()
    render(<ChessBoard fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" orientation="black" />)
    expect(screen.getAllByText('a').length).toBeGreaterThan(0)
    expect(screen.getAllByText('8').length).toBeGreaterThan(0)
    const onClose = vi.fn()
    render(
      <BoardModal
        fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        orientation="white"
        onClose={onClose}
      />,
    )
    expect(screen.queryByText('e4')).not.toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Close' })[0]!)
    expect(onClose).toHaveBeenCalled()

    const review: GameReview = {
      moves: [
        {
          ply: 1,
          san: 'e4',
          uci: 'e2e4',
          side: 'white',
          label: 'Best',
          accuracy: 100,
          fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          winBefore: 50,
          winAfter: 52,
        },
      ],
      winPercents: [50, 52],
      summary: {
        humanAccuracy: 91.2,
        botAccuracy: 80,
        humanCounts: { Brilliant: 0, Best: 1, Great: 0, Excellent: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0 },
        botCounts: { Brilliant: 0, Best: 0, Great: 0, Excellent: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0 },
        labels: MOVE_LABELS,
      },
    }
    const onExplore = vi.fn()
    render(<Review review={null} loading onExplore={onExplore} onMenu={() => undefined} />)
    render(<Review review={null} loading progress={{ done: 1, total: 4 }} onExplore={onExplore} onMenu={() => undefined} />)
    expect(screen.getByText('Analyzing the game… 1/4')).toBeInTheDocument()
    render(<Review review={null} loading={false} error="Could not analyze this game." onExplore={onExplore} onMenu={() => undefined} />)
    expect(screen.getByText('Could not analyze this game.')).toBeInTheDocument()
    render(<Review review={review} loading={false} onExplore={onExplore} onMenu={() => undefined} />)
    expect(screen.getByTestId('accuracy-table')).toHaveTextContent('91.2%')
    const table = screen.getByTestId('accuracy-table')
    for (const label of MOVE_LABELS) expect(table.querySelector(`[data-icon="${label}"] svg`)).not.toBeNull()
    await user.click(screen.getByRole('button', { name: /e4/ }))
    expect(onExplore).toHaveBeenCalled()

    const onChange = vi.fn()
    const state = {
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      selected: 0,
      ply: 0,
      lines: [{ multipv: 1, scoreLabel: '+0.2', uciMoves: ['e2e4', 'e7e5'], sanMoves: ['e4', 'e5'] }],
    }
    render(<Explore state={null} orientation="white" title="Explain White e4" playedLabel="YOUR MOVE" onChange={onChange} onBack={() => undefined} />)
    render(<Explore state={state} orientation="white" title="Explain White e4" playedLabel="YOUR MOVE" onChange={onChange} onBack={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(onChange).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'e5' }))
    expect(onChange).toHaveBeenLastCalledWith({ ...state, ply: 2 })
  })
})

describe('Play and App', () => {
  it('waits for the speech model before starting', async () => {
    voskUi.ready = false
    let release: () => void = () => undefined
    voskUi.prepare = async (onProgress) => {
      onProgress?.({ loaded: 10, total: 40 })
      onProgress?.({ loaded: 5, total: null })
      await new Promise<void>((resolve) => {
        release = resolve
      })
    }
    const user = userEvent.setup()
    render(
      <Play
        engine={createFakeEngine(['e7e5'])}
        speaker={silentSpeaker()}
        human="white"
        rating={1200}
        onEnded={() => undefined}
        onNewGame={() => undefined}
        onQuit={() => undefined}
      />,
    )
    expect(screen.getByTestId('speech-load-status')).toHaveTextContent('Loading speech')
    expect(screen.queryByTestId('listen-status')).not.toBeInTheDocument()
    expect(await screen.findByText('25%')).toBeInTheDocument()
    release()
    expect(await screen.findByTestId('listen-status')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pause' }))
  })

  it('retries when the speech model fails to load', async () => {
    voskUi.ready = false
    voskUi.prepare = async () => {
      throw new Error('vosk-download-failed')
    }
    const user = userEvent.setup()
    const onQuit = vi.fn()
    render(
      <Play
        engine={createFakeEngine(['e7e5'])}
        speaker={silentSpeaker()}
        human="white"
        rating={1200}
        onEnded={() => undefined}
        onNewGame={() => undefined}
        onQuit={onQuit}
      />,
    )
    expect(await screen.findByTestId('speech-load-status')).toHaveTextContent('Speech unavailable')
    expect(screen.getByText(/Could not download the speech model/)).toBeInTheDocument()
    voskUi.prepare = async () => undefined
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('listen-status')).toBeInTheDocument()
  })

  it('runs the audio play HUD', async () => {
    const user = userEvent.setup()
    render(
      <Play
        engine={createFakeEngine(['e7e5'])}
        speaker={silentSpeaker()}
        human="white"
        rating={1200}
        onEnded={() => undefined}
        onNewGame={() => undefined}
        onQuit={() => undefined}
      />,
    )
    expect(await screen.findByTestId('listen-status')).toBeInTheDocument()
    expect(screen.getByTestId('voice-meter')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'View Board' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText(/Say a move/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('button', { name: 'Quit to Main Menu' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Commands' }))
    expect(screen.getByRole('dialog', { name: 'Commands' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'NATO files' })).toBeInTheDocument()
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Hotel')).toBeInTheDocument()
    expect(screen.getByText('knight to foxtrot three')).toBeInTheDocument()
    expect(screen.getByText('undo last move')).toBeInTheDocument()
    expect(screen.queryByText('resume game')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Resume' }))
  })

  it('starts from the menu', async () => {
    const user = userEvent.setup()
    render(
      <App
        deps={{
          createEngine: () => createFakeEngine(['e7e5']),
          speaker: silentSpeaker(),
        }}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Start Game' }))
    expect(await screen.findByTestId('listen-status')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await user.click(screen.getByRole('button', { name: 'Quit to Main Menu' }))
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeInTheDocument()
  })

  it('auto-plays a random test game into review', async () => {
    window.history.replaceState({}, '', '/?randomTestGame=true')
    const user = userEvent.setup()
    render(
      <App
        deps={{
          createEngine: () => createFakeEngine(['f2f3', 'e7e5', 'g2g4', 'd8h4']),
          speaker: silentSpeaker(),
        }}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Start Game' }))
    expect(await screen.findByTestId('accuracy-table')).toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('saves an unfinished game and resumes it from Previous Games', async () => {
    const user = userEvent.setup()
    render(
      <App deps={{ createEngine: () => createFakeEngine(['e2e4', 'e7e5']), speaker: silentSpeaker() }} />,
    )
    await user.click(screen.getByRole('button', { name: 'Previous Games' }))
    expect(screen.getByText(/No games yet/)).toBeInTheDocument()
    expect(screen.getByTestId('player-rating')).toHaveTextContent('Your Rating: 1000')
    await user.click(screen.getByRole('button', { name: 'Back' }))

    await user.selectOptions(screen.getByLabelText('Side'), 'black')
    await user.click(screen.getByRole('button', { name: 'Start Game' }))
    await screen.findByText(/White moves pawn echo/)
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await user.click(screen.getByRole('button', { name: 'Quit to Main Menu' }))

    await user.click(screen.getByRole('button', { name: 'Previous Games' }))
    expect(screen.getByText('Unfinished')).toBeInTheDocument()
    expect(screen.getByText(/Black · Rating 1200 · 1 move$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Resume game/ }))
    expect(await screen.findByText(/Game resumed\. You are Black/)).toBeInTheDocument()
    expect(loadGames()).toHaveLength(1)
  })

  it('reviews a finished game from Previous Games', async () => {
    saveGame({
      id: '1',
      startedAt: 1,
      updatedAt: 1,
      human: 'white',
      rating: 900,
      autoPlay: false,
      moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
      finished: true,
      resultText: 'Checkmate. I win.',
    })
    const user = userEvent.setup()
    render(<App deps={{ createEngine: () => createFakeEngine(), speaker: silentSpeaker() }} />)
    await user.click(screen.getByRole('button', { name: 'Previous Games' }))
    expect(screen.getByText('Checkmate. I win.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Review game/ }))
    expect(await screen.findByTestId('accuracy-table')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Qh4#/ })).toBeInTheDocument()
  })
})
