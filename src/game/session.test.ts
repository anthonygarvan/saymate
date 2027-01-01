import { describe, expect, it, vi } from 'vitest'
import { createFakeEngine } from '../engine/fakeEngine.ts'
import { silentSpeaker } from '../test/speaker.ts'
import { GameSession } from './session.ts'
import { bumpRating, DEFAULT_SETTINGS, startSide } from './settings.ts'

describe('settings', () => {
  it('bumps rating and resolves side', () => {
    expect(bumpRating(500, -1)).toBe(500)
    expect(bumpRating(2000, 1)).toBe(2000)
    expect(bumpRating(1200, 1)).toBe(1250)
    expect(DEFAULT_SETTINGS.sideChoice).toBe('random')
    expect(startSide({ rating: 1200, sideChoice: 'black' })).toBe('black')
    expect(startSide({ rating: 1200, sideChoice: 'random' }, () => 0.1)).toBe('white')
    expect(startSide({ rating: 1200, sideChoice: 'random' }, () => 0.9)).toBe('black')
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
  it('repairs a near-miss hearing to the unique legal move', async () => {
    const { session, speaker } = await started('white', ['e7e5'])
    await session.handleUtterance('d2 to b4')
    expect(session.game.movesSan()).toEqual(['d4', 'e5'])
    await session.handleUtterance('d2 to p4')
    expect(speaker.lines.at(-1)).toMatch(/not legal|more than one/)
  })

  it('asks to wait when a recovered move arrives on the bot turn', async () => {
    const { session, speaker } = await started()
    session.game.applyUci('e2e4')
    await session.handleUtterance('d7 to p5')
    expect(speaker.lines.at(-1)).toMatch(/my move/)
    const silent = speaker.lines.length
    await session.handleUtterance('zzzz')
    expect(speaker.lines).toHaveLength(silent)
  })

  it('undoes the last human move and the bot reply', async () => {
    const { session, speaker } = await started('white', ['e7e5', 'e7e5', 'b8c6'])
    await session.handleUtterance('undo last move')
    expect(speaker.lines.at(-1)).toMatch(/no move to undo/)
    await session.handleUtterance('pawn e2 to e4')
    expect(session.game.movesSan()).toEqual(['e4', 'e5'])
    await session.handleUtterance('undo my last move')
    expect(session.game.movesSan()).toEqual([])
    expect(session.phase).toBe('listening')
    expect(speaker.lines.at(-1)).toMatch(/Undid White moves pawn echo 2 to echo 4/)
    await session.handleUtterance('pawn e2 to e4')
    await session.handleUtterance('knight to f3')
    expect(session.game.movesSan()).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
    await session.handleUtterance('undo last move')
    expect(session.game.movesSan()).toEqual(['e4', 'e5'])

    const black = await started('black', ['e2e4'])
    await black.session.handleUtterance('undo my last move')
    expect(black.speaker.lines.at(-1)).toMatch(/no move to undo/)
    expect(black.session.game.movesSan()).toEqual(['e4'])
  })

  it('plays a spoken move and bot reply', async () => {
    const { session, speaker } = await started()
    await session.handleUtterance('pawn e2 to e4')
    expect(session.game.movesSan()).toEqual(['e4', 'e5'])
    await session.handleUtterance('knight to f3')
    expect(session.game.movesSan()[2]).toBe('Nf3')
    expect(speaker.lines[0]).toBe('Game start. You are White. Rating 1200.')
    expect(speaker.lines.some((line) => line.includes('Black moves pawn echo'))).toBe(true)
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

  it('auto-plays both sides through to reviewable endings', async () => {
    const speaker = silentSpeaker()
    const foolsMate = new GameSession({
      engine: createFakeEngine(['f2f3', 'e7e5', 'g2g4', 'd8h4']),
      speaker,
      human: 'white',
      rating: 800,
      autoPlay: true,
    })
    await foolsMate.start()
    expect(foolsMate.game.isCheckmate()).toBe(true)
    expect(foolsMate.phase).toBe('ended')
    expect(foolsMate.resultText).toMatch(/Black wins/)
    await foolsMate.handleUtterance('pawn e2 to e4')
    expect(foolsMate.game.movesSan()).toHaveLength(4)

    const whiteMate = new GameSession({
      engine: createFakeEngine(['f7f8']),
      speaker,
      human: 'black',
      rating: 1000,
      fen: '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',
      autoPlay: true,
    })
    await whiteMate.start()
    expect(whiteMate.resultText).toMatch(/White wins/)

    const stale = new GameSession({
      engine: createFakeEngine(['b2b6']),
      speaker,
      human: 'white',
      rating: 1000,
      fen: 'k7/8/8/8/8/8/1Q6/7K w - - 0 1',
      autoPlay: true,
    })
    await stale.start()
    expect(stale.resultText).toMatch(/Stalemate/)

    const draw = new GameSession({
      engine: createFakeEngine(['e1d1']),
      speaker,
      human: 'white',
      rating: 1000,
      fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 99 80',
      autoPlay: true,
    })
    await draw.start()
    expect(draw.resultText).toMatch(/draw/)

    const limited = new GameSession({
      engine: createFakeEngine(['e2e4', 'e7e5']),
      speaker,
      human: 'white',
      rating: 1000,
      autoPlay: true,
      maxPlies: 1,
    })
    await limited.start()
    expect(limited.resultText).toMatch(/move limit/)

    const alreadyOver = new GameSession({
      engine: createFakeEngine(),
      speaker,
      human: 'white',
      rating: 1000,
      fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',
      autoPlay: true,
    })
    await alreadyOver.start()
    expect(alreadyOver.phase).toBe('ended')

    const stuck = new GameSession({
      engine: {
        ...createFakeEngine(),
        async bestMove() {
          return ''
        },
      },
      speaker,
      human: 'white',
      rating: 1000,
      autoPlay: true,
    })
    await stuck.start()
    expect(stuck.phase).toBe('ended')
    expect(stuck.resultText).toMatch(/could not find a move/)
  })

  it('does not start auto play while paused', async () => {
    const session = new GameSession({
      engine: createFakeEngine(['e2e4']),
      speaker: silentSpeaker(),
      human: 'white',
      rating: 1100,
      autoPlay: true,
    })
    session.pause()
    await session.start()
    expect(session.phase).toBe('paused')
    expect(session.game.movesSan()).toEqual([])
  })

  it('does not wait for speech during auto play', async () => {
    const speaker = silentSpeaker()
    const session = new GameSession({
      engine: createFakeEngine(['f2f3', 'e7e5', 'g2g4', 'd8h4']),
      speaker,
      human: 'white',
      rating: 1100,
      autoPlay: true,
    })
    await session.start()
    expect(speaker.lines).toEqual([])
    expect(session.lastSpeech).toMatch(/Black wins/)
    expect(session.phase).toBe('ended')
  })

  it('pauses and resumes an auto-played game', async () => {
    const engine = createFakeEngine(['e2e4', 'e7e5', 'g1f3', 'b8c6'])
    const bestMove = engine.bestMove.bind(engine)
    engine.bestMove = async (fen, rating) => {
      await new Promise((resolve) => setTimeout(resolve, 25))
      return bestMove(fen, rating)
    }
    const session = new GameSession({
      engine,
      speaker: silentSpeaker(),
      human: 'white',
      rating: 1100,
      autoPlay: true,
      maxPlies: 2,
    })
    const startPromise = session.start()
    await vi.waitFor(() => {
      expect(session.phase).toBe('thinking')
    })
    session.pause()
    await startPromise
    expect(session.phase).toBe('paused')
    session.resume()
    await vi.waitFor(() => {
      expect(session.phase).toBe('ended')
    })
    expect(session.game.movesSan().length).toBeGreaterThan(0)
  })

  it('resumes a saved game on either side to move', async () => {
    const speaker = silentSpeaker()
    const humanToMove = new GameSession({
      engine: createFakeEngine(['b8c6']),
      speaker,
      human: 'white',
      rating: 1200,
      moves: ['e2e4', 'e7e5'],
    })
    await humanToMove.start()
    expect(speaker.lines[0]).toMatch(/Game resumed\. You are White\..*Last move: Black moves pawn/)
    expect(humanToMove.phase).toBe('listening')
    await humanToMove.handleUtterance('knight to f3')
    expect(humanToMove.game.movesSan()).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])

    const botToMove = new GameSession({
      engine: createFakeEngine(['e7e5']),
      speaker,
      human: 'white',
      rating: 1200,
      moves: ['e2e4'],
    })
    await botToMove.start()
    expect(botToMove.game.movesSan()).toEqual(['e4', 'e5'])
    expect(botToMove.phase).toBe('listening')
  })

  it('stays paused when paused while a move is read out, then lets the bot reply', async () => {
    const speaker = silentSpeaker()
    const session = new GameSession({ engine: createFakeEngine(['e7e5']), speaker, human: 'white', rating: 1200 })
    await session.start()
    speaker.speak = async () => session.pause()
    await session.handleUtterance('pawn e2 to e4')
    expect(session.phase).toBe('paused')
    expect(session.game.movesSan()).toEqual(['e4'])

    await session.handleUtterance('resume game')
    expect(session.phase).toBe('paused')

    speaker.speak = async () => undefined
    session.resume()
    await vi.waitFor(() => expect(session.phase).toBe('listening'))
    expect(session.game.movesSan()).toEqual(['e4', 'e5'])
  })

  it('does not start a second bot move when resumed mid-search', async () => {
    const engine = createFakeEngine()
    const releases: Array<(uci: string) => void> = []
    engine.bestMove = () => new Promise((resolve) => releases.push(resolve))
    const session = new GameSession({ engine, speaker: silentSpeaker(), human: 'black', rating: 1200 })
    const starting = session.start()
    await vi.waitFor(() => expect(releases).toHaveLength(1))
    session.pause()
    session.resume()
    expect(session.phase).toBe('thinking')
    releases[0]!('e2e4')
    await starting
    expect(releases).toHaveLength(1)
    expect(session.game.movesSan()).toEqual(['e4'])
    expect(session.phase).toBe('listening')
  })

  it('ends the game on resume when the bot mated during the pause', async () => {
    const engine = createFakeEngine()
    let release: ((uci: string) => void) | undefined
    engine.bestMove = () => new Promise((resolve) => (release = resolve))
    const session = new GameSession({
      engine,
      speaker: silentSpeaker(),
      human: 'white',
      rating: 1200,
      moves: ['f2f3', 'e7e5', 'g2g4'],
    })
    const starting = session.start()
    await vi.waitFor(() => expect(release).toBeDefined())
    session.pause()
    release!('d8h4')
    await starting
    expect(session.phase).toBe('paused')
    session.resume()
    await vi.waitFor(() => expect(session.phase).toBe('ended'))
    expect(session.resultText).toMatch(/checkmate/i)
  })
})
