import { describe, expect, it, vi } from 'vitest'
import { createFakeEngine } from '../engine/fakeEngine.ts'
import { silentSpeaker } from '../test/speaker.ts'
import { GameSession } from './session.ts'
import { bumpRating, startSide } from './settings.ts'

describe('settings', () => {
  it('bumps rating and resolves side', () => {
    expect(bumpRating(500, -1)).toBe(500)
    expect(bumpRating(2000, 1)).toBe(2000)
    expect(bumpRating(1200, 1)).toBe(1250)
    expect(startSide({ rating: 1200, sideChoice: 'black' })).toBe('black')
  })
})

async function started(human: 'white' | 'black' = 'white', replies: string[] = ['e7e5']) {
  const speaker = silentSpeaker()
  const session = new GameSession({
    engine: createFakeEngine(replies),
    speaker,
    human,
    rating: 1200,
  })
  await session.start()
  return { session, speaker }
}

describe('GameSession', () => {
  it('plays a spoken move and bot reply', async () => {
    const { session, speaker } = await started()
    await session.handleUtterance('pawn e2 to e4')
    expect(session.game.movesSan()).toEqual(['e4', 'e5'])
    await session.handleUtterance('knight to f3')
    expect(session.game.movesSan()[2]).toBe('Nf3')
    expect(speaker.lines.some((line) => line.includes('Black moves pawn'))).toBe(true)
  })

  it('lets the bot open when the human is black', async () => {
    const { session } = await started('black', ['e2e4'])
    expect(session.game.movesSan()[0]).toBe('e4')
  })

  it('handles commands, illegal speech, pause, and forfeit', async () => {
    const { session, speaker } = await started()
    const spokenBeforeNoise = speaker.lines.length
    await session.handleUtterance('nonsense phrase')
    await session.handleUtterance('')
    expect(speaker.lines).toHaveLength(spokenBeforeNoise)
    await session.handleUtterance('white moves pawn e2 to e5')
    expect(speaker.lines.at(-1)).toMatch(/not legal/)
    await session.handleUtterance('whose move is it')
    expect(speaker.lines.at(-1)).toMatch(/your move/)
    await session.handleUtterance('check')
    await session.handleUtterance('checkmate')
    await session.handleUtterance('repeat')
    session.game.applyUci('e2e4')
    await session.handleUtterance('whose turn is it')
    expect(speaker.lines.at(-1)).toMatch(/my move/)
    await session.handleUtterance('white moves pawn d2 to d4')
    session.pause()
    await session.handleUtterance('white moves pawn e2 to e4')
    await session.handleUtterance('resume game')
    await session.handleUtterance('resume')
    await session.handleUtterance('pause game')
    expect(session.phase).toBe('paused')
    session.resume()
    session.resume()
    await session.handleUtterance('forfeit')
    expect(session.phase).toBe('ended')
    expect(speaker.lines.at(-1)).toMatch(/forfeited/)
    session.pause()
  })

  it('starts a new game from voice and ignores input while thinking', async () => {
    const { session } = await started()
    session.phase = 'thinking'
    await session.handleUtterance('white moves pawn e2 to e4')
    session.phase = 'listening'
    await session.handleUtterance('start a new game')
    expect(session.resultText).toBe('new-game')
  })

  it('announces checkmate', async () => {
    const speaker = silentSpeaker()
    const session = new GameSession({
      engine: createFakeEngine(['e7e5', 'b8c6', 'g8f6']),
      speaker,
      human: 'white',
      rating: 1500,
    })
    await session.start()
    await session.handleUtterance('white moves pawn e2 to e4')
    await session.handleUtterance('white moves queen d1 to h5')
    await session.handleUtterance('white moves bishop f1 to c4')
    await session.handleUtterance('white moves queen h5 to f7')
    expect(session.game.isCheckmate()).toBe(true)
    expect(session.phase).toBe('ended')
  })

  it('covers repeat fallback, pause during speech, stalemate, and draws', async () => {
    const speaker = silentSpeaker()
    const session = new GameSession({
      engine: createFakeEngine(),
      speaker,
      human: 'white',
      rating: 1000,
    })
    await session.start()
    session.lastSpeech = ''
    await session.handleUtterance('repeat')
    expect(speaker.lines.at(-1)).toMatch(/nothing to repeat/)

    let release: (() => void) | undefined
    const slow = {
      speak: () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
      cancel() {
        release?.()
      },
    }
    const pausedSpeech = new GameSession({
      engine: createFakeEngine(['e7e5']),
      speaker: slow,
      human: 'white',
      rating: 1000,
    })
    const startPromise = pausedSpeech.start()
    await vi.waitFor(() => {
      if (!release) throw new Error('speech not started')
    })
    pausedSpeech.pause()
    await startPromise
    expect(pausedSpeech.phase).toBe('paused')

    const stale = new GameSession({
      engine: createFakeEngine(),
      speaker,
      human: 'white',
      rating: 1000,
      fen: 'k7/8/8/8/8/8/1Q6/7K w - - 0 1',
    })
    await stale.start()
    await stale.handleUtterance('white moves queen b2 to b6')
    expect(stale.game.isStalemate()).toBe(true)
    expect(stale.phase).toBe('ended')
    expect(stale.resultText).toMatch(/Stalemate/)

    const draw = new GameSession({
      engine: createFakeEngine(),
      speaker,
      human: 'white',
      rating: 1000,
      fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 99 80',
    })
    await draw.start()
    await draw.handleUtterance('white moves king e1 to d1')
    expect(draw.game.isDraw()).toBe(true)
    expect(draw.phase).toBe('ended')
    expect(draw.resultText).toMatch(/draw/)

    const checking = new GameSession({
      engine: createFakeEngine(['h1h8']),
      speaker,
      human: 'black',
      rating: 1000,
      fen: '4k3/8/8/8/8/8/8/4K2R w - - 0 1',
    })
    await checking.start()
    expect(checking.game.inCheck()).toBe(true)

    const mating = new GameSession({
      engine: createFakeEngine(['f7f8']),
      speaker,
      human: 'black',
      rating: 1000,
      fen: '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',
    })
    await mating.start()
    expect(mating.game.isCheckmate()).toBe(true)

    const stuck = new GameSession({
      engine: {
        ...createFakeEngine(),
        async bestMove() {
          return ''
        },
      },
      speaker,
      human: 'black',
      rating: 1000,
    })
    await stuck.start()
    expect(speaker.lines.at(-1)).toMatch(/could not find a move/)
  })
})
