import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { BoardModal } from './BoardModal.tsx'
import { ChessBoard } from './ChessBoard.tsx'
import { Explore } from './Explore.tsx'
import { Menu } from './Menu.tsx'
import { Play } from './Play.tsx'
import { Review } from './Review.tsx'
import { createFakeEngine } from '../engine/fakeEngine.ts'
import { silentSpeaker } from '../test/speaker.ts'
import { DEFAULT_SETTINGS } from '../game/settings.ts'
import type { GameReview } from '../review/analyzeGame.ts'
import { MOVE_LABELS } from '../review/classify.ts'

class FakeRecognition {
  continuous = false
  interimResults = false
  lang = ''
  onresult: ((event: SpeechRecognitionEvent) => void) | null = null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null = null
  onend: (() => void) | null = null
  start() {}
  stop() {}
  abort() {}
}

function installSpeech() {
  vi.stubGlobal('SpeechRecognition', FakeRecognition)
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
}

describe('Menu', () => {
  it('changes rating and side, then starts', async () => {
    installSpeech()
    const user = userEvent.setup()
    const onChange = vi.fn()
    const onStart = vi.fn()
    render(<Menu settings={DEFAULT_SETTINGS} onChange={onChange} onStart={onStart} />)
    expect(screen.getByRole('heading', { name: 'Saymate' })).toBeInTheDocument()
    expect(screen.getByText('Audio-first chess for distraction-free play on IRL boards.')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Increase rating'))
    expect(onChange).toHaveBeenCalled()
    await user.selectOptions(screen.getByLabelText('Side'), 'black')
    await user.click(screen.getByRole('button', { name: 'Start Game' }))
    expect(onStart).toHaveBeenCalled()
  })

  it('warns when speech is missing', () => {
    vi.stubGlobal('SpeechRecognition', undefined)
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    render(<Menu settings={{ rating: 500, sideChoice: 'white' }} onChange={() => undefined} onStart={() => undefined} />)
    expect(screen.getByRole('status')).toHaveTextContent(/Speech recognition/)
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
        moves={['e4']}
        orientation="white"
        onClose={onClose}
      />,
    )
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
        humanCounts: { Best: 1, Great: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0 },
        botCounts: { Best: 0, Great: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0 },
        labels: MOVE_LABELS,
      },
    }
    const onExplore = vi.fn()
    render(<Review review={null} loading onExplore={onExplore} onMenu={() => undefined} />)
    render(<Review review={review} loading={false} onExplore={onExplore} onMenu={() => undefined} />)
    expect(screen.getByTestId('accuracy-table')).toHaveTextContent('91.2%')
    await user.click(screen.getByRole('button', { name: /e4/ }))
    expect(onExplore).toHaveBeenCalled()

    const onChange = vi.fn()
    const state = {
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      selected: 0,
      ply: 0,
      lines: [{ multipv: 1, scoreLabel: '+0.2', uciMoves: ['e2e4', 'e7e5'], sanMoves: ['e4', 'e5'] }],
    }
    render(<Explore state={null} orientation="white" onChange={onChange} onBack={() => undefined} />)
    render(<Explore state={state} orientation="white" onChange={onChange} onBack={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(onChange).toHaveBeenCalled()
  })
})

describe('Play and App', () => {
  it('runs the audio play HUD', async () => {
    installSpeech()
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
    expect(screen.getByText('knight to f3')).toBeInTheDocument()
    expect(screen.queryByText('resume game')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Resume' }))
  })

  it('starts from the menu', async () => {
    installSpeech()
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
})
