import { describe, expect, it, vi } from 'vitest'
import { ChessGame } from '../chess/game.ts'
import { ChessGame as VoiceGame } from '../chess/game.ts'
import { speechPhrases } from './phrases.ts'
import { fileSpellings, lastWords, normalizeTranscript } from './normalize.ts'
import { filesSoundAlike, joinSpokenSquares, squaresSoundAlike } from './homophones.ts'
import { interpretMove, recoverHeardMove } from './interpret.ts'
import { parseCommand, resolveMove } from './parseCommand.ts'
import { createSpeaker } from './speak.ts'

describe('normalize', () => {
  it('maps speech artifacts to squares', () => {
    expect(normalizeTranscript('White moves pawn E two to E four')).toBe('white moves pawn e2 to e4')
    expect(normalizeTranscript('black night gee eight to ef six')).toContain('knight')
    expect(normalizeTranscript('see four')).toBe('c4')
    expect(lastWords('one two three four five six seven eight nine ten eleven', 10).split(' ')).toHaveLength(10)
    expect(normalizeTranscript('king side')).toContain('kingside')
    expect(normalizeTranscript('queen side')).toContain('queenside')
    expect(normalizeTranscript('pawn e4 takes d5')).toContain('takes')
    expect(normalizeTranscript('white castles kingside')).toContain('kingside')
    expect(normalizeTranscript('move pawn e2 to e4')).toContain('moves')
    expect(normalizeTranscript('echo two to echo four')).toBe('e2 to e4')
    expect(normalizeTranscript('delta two to delta four')).toBe('d2 to d4')
    expect(normalizeTranscript('alfa two to alpha four')).toBe('a2 to a4')
    expect(normalizeTranscript('bravo knight golf eight to foxtrot six')).toContain('g8 to f6')
    expect(normalizeTranscript('charlie four takes delta five')).toBe('c4 takes d5')
    expect(normalizeTranscript('hotel two to hotel four')).toBe('h2 to h4')
    expect(fileSpellings('e')).toEqual(['e', 'echo'])
    expect(fileSpellings('z')).toEqual(['z'])
  })
})

describe('parseCommand', () => {
  it('parses moves and commands', () => {
    expect(parseCommand('').ok).toBe(false)
    expect(parseCommand('white moves pawn e2 to e4')).toMatchObject({ ok: true, command: { type: 'move', from: 'e2', to: 'e4' } })
    expect(parseCommand('e2 to e4').ok).toBe(true)
    expect(parseCommand('echo two to echo four')).toMatchObject({ ok: true, command: { type: 'move', from: 'e2', to: 'e4' } })
    expect(parseCommand('pawn delta two to delta four')).toMatchObject({ ok: true, command: { type: 'move', from: 'd2', to: 'd4' } })
    expect(parseCommand('knight to foxtrot three')).toMatchObject({ ok: true, command: { type: 'move', piece: 'knight', to: 'f3' } })
    expect(parseCommand('e2 e4').ok).toBe(true)
    expect(parseCommand('knight to f3')).toMatchObject({ ok: true, command: { type: 'move', piece: 'knight', from: '', to: 'f3' } })
    expect(parseCommand('pawn e4')).toMatchObject({ ok: true, command: { type: 'move', piece: 'pawn', to: 'e4' } })
    expect(parseCommand('pawn to e8 knight')).toMatchObject({ ok: true, command: { promotion: 'knight', to: 'e8' } })
    expect(parseCommand('black knight g8 to f6').ok).toBe(true)
    expect(parseCommand('white pawn e4 takes d5').ok).toBe(true)
    expect(parseCommand('white pawn e7 to e8 queen').ok).toBe(true)
    expect(parseCommand('white castles kingside')).toMatchObject({ command: { castle: 'kingside' } })
    expect(parseCommand('black castles queenside').ok).toBe(true)
    expect(parseCommand('repeat')).toMatchObject({ command: { type: 'repeat' } })
    expect(parseCommand('pause game')).toMatchObject({ command: { type: 'pause' } })
    expect(parseCommand('pause')).toMatchObject({ command: { type: 'pause' } })
    expect(parseCommand('resume game')).toMatchObject({ command: { type: 'resume' } })
    expect(parseCommand('resume')).toMatchObject({ command: { type: 'resume' } })
    expect(parseCommand('start a new game')).toMatchObject({ command: { type: 'new-game' } })
    expect(parseCommand('forfeit')).toMatchObject({ command: { type: 'forfeit' } })
    expect(parseCommand('undo last move')).toMatchObject({ command: { type: 'undo' } })
    expect(parseCommand('undo my last move')).toMatchObject({ command: { type: 'undo' } })
    expect(parseCommand('checkmate')).toMatchObject({ command: { type: 'checkmate' } })
    expect(parseCommand('check')).toMatchObject({ command: { type: 'check' } })
    expect(parseCommand('whose move is it')).toMatchObject({ command: { type: 'whose-turn' } })
    expect(parseCommand('whose turn is it?')).toMatchObject({ command: { type: 'whose-turn' } })
    expect(parseCommand("who's turn is it")).toMatchObject({ command: { type: 'whose-turn' } })
    expect(parseCommand('who is to move')).toMatchObject({ command: { type: 'whose-turn' } })
    expect(parseCommand('whos turn is it')).toMatchObject({ command: { type: 'whose-turn' } })
    expect(parseCommand("who's move is it")).toMatchObject({ command: { type: 'whose-turn' } })
    expect(parseCommand('hello there').ok).toBe(false)
  })

  it('resolves legal and illegal moves', () => {
    const game = new ChessGame()
    const parsed = parseCommand('white moves pawn e2 to e4')
    if (!parsed.ok || parsed.command.type !== 'move') throw new Error('parse')
    expect(resolveMove(game, parsed.command).ok).toBe(true)
    expect(resolveMove(game, { type: 'move', side: 'black', from: 'e2', to: 'e4' }).ok).toBe(false)
    expect(resolveMove(game, { type: 'move', from: 'e2', to: 'e5' }).ok).toBe(false)
    expect(resolveMove(game, { type: 'move', piece: 'knight', from: 'e2', to: 'e4' }).ok).toBe(false)
    expect(resolveMove(game, { type: 'move', from: '', to: '', castle: 'kingside' }).ok).toBe(false)

    const castle = new ChessGame()
    for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']) castle.applyUci(uci)
    expect(resolveMove(castle, { type: 'move', from: '', to: '', castle: 'kingside' }).ok).toBe(true)
    const readyQs = new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    expect(resolveMove(readyQs, { type: 'move', from: '', to: '', castle: 'queenside' }).ok).toBe(true)
    expect(resolveMove(game, { type: 'move', piece: 'pawn', from: 'e2', to: 'e4', promotion: 'queen' }).ok).toBe(false)
    expect(resolveMove(game, { type: 'move', from: 'e2', to: 'e4' }).ok).toBe(true)
    expect(resolveMove(game, { type: 'move', piece: 'knight', from: '', to: 'f3' }).ok).toBe(true)
    expect(resolveMove(game, { type: 'move', piece: 'knight', from: '', to: 'e5' }).ok).toBe(false)
    expect(resolveMove(game, { type: 'move', piece: 'pawn', from: '', to: 'e4' }).ok).toBe(true)
    expect(resolveMove(game, { type: 'move', from: '', to: 'e4' }).ok).toBe(true)
    expect(resolveMove(game, { type: 'move', from: '', to: 'e5' }).ok).toBe(false)

    const doubled = new ChessGame()
    for (const uci of ['g1f3', 'a7a6', 'b1c3', 'a6a5', 'f3d4', 'a5a4']) doubled.applyUci(uci)
    expect(resolveMove(doubled, { type: 'move', piece: 'knight', from: '', to: 'e5' }).ok).toBe(false)
    const ambiguous = resolveMove(doubled, { type: 'move', piece: 'knight', from: '', to: 'b5' })
    expect(ambiguous.ok).toBe(false)
    if (!ambiguous.ok) expect(ambiguous.reason).toMatch(/starting square/)
    const loose = resolveMove(doubled, { type: 'move', from: '', to: 'b5' })
    expect(loose.ok).toBe(false)

    const promo = new ChessGame('7k/4P3/8/8/8/8/8/4K3 w - - 0 1')
    expect(resolveMove(promo, { type: 'move', piece: 'pawn', from: '', to: 'e8' }).ok).toBe(true)
    expect(resolveMove(promo, { type: 'move', piece: 'pawn', from: '', to: 'e8', promotion: 'knight' }).ok).toBe(true)
  })

  it('repairs illegal hearings to a unique legal homophone', () => {
    const game = new ChessGame()
    expect(filesSoundAlike('d', 'd')).toBe(true)
    expect(filesSoundAlike('b', 'd')).toBe(true)
    expect(filesSoundAlike('a', 'b')).toBe(false)
    expect(squaresSoundAlike('b4', 'd4')).toBe(true)
    expect(squaresSoundAlike('b4', 'd5')).toBe(false)
    expect(squaresSoundAlike('44', 'd4')).toBe(false)
    expect(joinSpokenSquares('p 4')).toBe('p4')

    const repaired = interpretMove(game, { type: 'move', from: 'd2', to: 'b4' })
    expect(repaired).toMatchObject({ ok: true, repaired: true, move: { from: 'd2', to: 'd4' } })
    expect(interpretMove(game, { type: 'move', from: 'e2', to: 'd4' })).toMatchObject({
      ok: true,
      repaired: true,
      move: { from: 'e2', to: 'e4' },
    })
    expect(interpretMove(game, { type: 'move', from: 'e2', to: 'e4' })).toMatchObject({ ok: true, repaired: false })
    expect(interpretMove(game, { type: 'move', from: 'e2', to: 'e5' }).ok).toBe(false)
    expect(interpretMove(game, { type: 'move', from: 'p2', to: 'e4' })).toMatchObject({
      ok: true,
      repaired: true,
      move: { from: 'e2', to: 'e4' },
    })
    expect(interpretMove(game, { type: 'move', side: 'black', from: 'e2', to: 'e4' }).ok).toBe(false)
    expect(interpretMove(game, { type: 'move', from: '', to: '', castle: 'kingside' }).ok).toBe(false)
    expect(interpretMove(game, { type: 'move', piece: 'knight', from: '', to: 'b3' })).toMatchObject({
      ok: true,
      repaired: true,
      move: { from: 'b1', to: 'c3' },
    })
    expect(interpretMove(game, { type: 'move', piece: 'knight', from: '', to: 'b5' }).ok).toBe(false)
    expect(interpretMove(game, { type: 'move', from: '', to: '' }).ok).toBe(false)

    const recovered = recoverHeardMove(game, 'd2 to p4')
    expect(recovered).toMatchObject({ ok: true, move: { from: 'd2', to: 'd4' } })
    expect(recoverHeardMove(game, 'pawn to p4')).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/more than one legal move/),
    })
    expect(recoverHeardMove(game, 'pawn to a5')?.ok).toBe(false)
    expect(recoverHeardMove(game, 'white pawn d2 to p4')).toMatchObject({ ok: true, move: { to: 'd4' } })
    expect(recoverHeardMove(game, 'hello there')).toBeNull()
    expect(recoverHeardMove(game, '')).toBeNull()
    expect(recoverHeardMove(game, 'knight to p3')).toMatchObject({ ok: true, move: { to: 'c3' } })

    const queen = new ChessGame('4k3/8/8/8/3Q4/8/8/4K3 w - - 0 1')
    expect(interpretMove(queen, { type: 'move', from: 'd4', to: 'b3' })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/more than one legal move/),
    })
    expect(interpretMove(queen, { type: 'move', piece: 'queen', from: '', to: 'b3' }).ok).toBe(false)
    expect(recoverHeardMove(queen, 'p4 to p3')?.ok).toBe(false)

    const doubled = new ChessGame()
    for (const uci of ['g1f3', 'a7a6', 'b1c3', 'a6a5', 'f3d4', 'a5a4']) doubled.applyUci(uci)
    expect(interpretMove(doubled, { type: 'move', piece: 'knight', from: '', to: 'b5' })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/starting square/),
    })

    const promo = new ChessGame('7k/4P3/8/8/8/8/8/4K3 w - - 0 1')
    expect(interpretMove(promo, { type: 'move', piece: 'pawn', from: 'e7', to: 'b8' })).toMatchObject({
      ok: true,
      move: { to: 'e8', promotion: 'q' },
    })
    expect(interpretMove(promo, { type: 'move', piece: 'pawn', from: 'e7', to: 'b8', promotion: 'knight' })).toMatchObject({
      ok: true,
      move: { promotion: 'n' },
    })
    expect(recoverHeardMove(promo, 'e7 to b8 knight')).toMatchObject({ ok: true, move: { promotion: 'n' } })
    expect(recoverHeardMove(promo, 'pawn to b8 knight')).toMatchObject({ ok: true, move: { promotion: 'n' } })
  })
})

describe('speak', () => {
  it('resolves immediately without synth', async () => {
    const speaker = createSpeaker(undefined)
    await speaker.speak('hello')
    await speaker.speak('')
    speaker.cancel()
  })

  it('speaks through speechSynthesis', async () => {
    const spoken: string[] = []
    const synth = {
      cancel: vi.fn(),
      speak: (utterance: SpeechSynthesisUtterance) => {
        spoken.push(utterance.text)
        utterance.onend?.(new Event('end') as SpeechSynthesisEvent)
      },
    } as unknown as SpeechSynthesis
    const speaker = createSpeaker(synth)
    await speaker.speak('Check')
    expect(spoken).toEqual(['Check'])
    speaker.cancel()

    const failing = {
      cancel: vi.fn(),
      speak: (utterance: SpeechSynthesisUtterance) => {
        utterance.onerror?.(new Event('error') as SpeechSynthesisErrorEvent)
      },
    } as unknown as SpeechSynthesis
    await createSpeaker(failing).speak('x')
  })
})

describe('speech phrases', () => {
  it('includes commands and legal moves', () => {
    const phrases = speechPhrases(new VoiceGame()).map((hint) => hint.phrase)
    expect(phrases).toContain('repeat')
    expect(phrases).toContain('undo last move')
    expect(phrases).toContain('e2 to e4')
    expect(phrases).toContain('pawn e2 to e4')
    expect(phrases).toContain('knight to f3')
    expect(phrases).toContain('echo two to echo four')
    expect(phrases).toContain('e two to echo four')
    expect(phrases).toContain('knight to foxtrot three')
    const capture = new VoiceGame()
    capture.applyUci('e2e4')
    capture.applyUci('d7d5')
    expect(speechPhrases(capture).some((hint) => hint.phrase.includes('takes'))).toBe(true)
  })
})
