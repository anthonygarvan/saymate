import { describe, expect, it, vi } from 'vitest'
import { ChessGame } from '../chess/game.ts'
import { ChessGame as VoiceGame } from '../chess/game.ts'
import { createListener, speechRecognitionSupported } from './listen.ts'
import { speechPhrases } from './phrases.ts'
import { lastWords, normalizeTranscript } from './normalize.ts'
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
  })
})

describe('parseCommand', () => {
  it('parses moves and commands', () => {
    expect(parseCommand('').ok).toBe(false)
    expect(parseCommand('white moves pawn e2 to e4')).toMatchObject({ ok: true, command: { type: 'move', from: 'e2', to: 'e4' } })
    expect(parseCommand('e2 to e4').ok).toBe(true)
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

class FakeRecognition {
  continuous = false
  interimResults = false
  lang = ''
  phrases: SpeechRecognitionPhrase[] | undefined
  onresult: SpeechRecognition['onresult'] = null
  onerror: SpeechRecognition['onerror'] = null
  onend: SpeechRecognition['onend'] = null
  start = vi.fn(() => {
    if (this.start.mock.calls.length > 3) throw new Error('fail')
  })
  stop = vi.fn()
  abort = vi.fn(() => {
    this.onend?.()
  })
}

describe('listen', () => {
  it('detects support and streams transcripts', () => {
    expect(speechRecognitionSupported({} as Window & typeof globalThis)).toBe(false)
    const rec = new FakeRecognition()
    const win = {
      SpeechRecognition: function () {
        return rec
      },
    } as unknown as Window & typeof globalThis
    expect(speechRecognitionSupported(win)).toBe(true)

    const events: string[] = []
    const listener = createListener(
      {
        onTranscript: (_full, tail, isFinal, latest) => events.push(`${tail}|${isFinal}|${latest}`),
        onError: (message) => events.push(message),
      },
      win,
    )
    listener.start()
    rec.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: false, length: 1, item: () => ({ transcript: 'white moves', confidence: 1 }) },
        item: () => ({ isFinal: false, 0: { transcript: 'white moves', confidence: 1 }, length: 1, item: () => ({ transcript: 'white moves', confidence: 1 }) }),
      },
    } as unknown as SpeechRecognitionEvent)
    rec.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: true, 0: { transcript: 'white moves pawn e2 to e4', confidence: 1 }, length: 1, item: () => ({ transcript: 'x', confidence: 1 }) },
        item: () => ({ isFinal: true, 0: { transcript: 'x', confidence: 1 }, length: 1, item: () => ({ transcript: 'x', confidence: 1 }) }),
      },
    } as unknown as SpeechRecognitionEvent)
    rec.onerror?.({ error: 'no-speech', message: '' } as SpeechRecognitionErrorEvent)
    rec.onerror?.({ error: 'aborted', message: '' } as SpeechRecognitionErrorEvent)
    rec.onerror?.({ error: 'network', message: '' } as SpeechRecognitionErrorEvent)
    expect(listener.listening).toBe(true)
    listener.pause()
    expect(listener.listening).toBe(false)
    listener.resume()
    listener.stop()
    listener.resume()
    expect(events.some((entry) => entry.includes('network'))).toBe(true)
  })

  it('handles missing recognition and start failure', () => {
    const listener = createListener({ onTranscript: () => undefined }, {} as Window & typeof globalThis)
    listener.start()
    listener.pause()
    listener.resume()
    listener.stop()

    const rec = new FakeRecognition()
    rec.start = vi.fn(() => {
      throw new Error('nope')
    })
    const errors: string[] = []
    const win = {
      webkitSpeechRecognition: function () {
        return rec
      },
    } as unknown as Window & typeof globalThis
    const failing = createListener({ onTranscript: () => undefined, onError: (m) => errors.push(m) }, win)
    failing.start()
    rec.onend?.()
    expect(errors).toContain('speech-start-failed')
    failing.stop()
  })

  it('biases recognition and refreshes after a quiet stretch', () => {
    vi.useFakeTimers()
    const instances: FakeRecognition[] = []
    class Phrase {
      phrase: string
      boost: number
      constructor(phrase: string, boost = 1) {
        this.phrase = phrase
        this.boost = boost
      }
    }
    const win = {
      SpeechRecognition: function () {
        const rec = new FakeRecognition()
        instances.push(rec)
        return rec
      },
      SpeechRecognitionPhrase: Phrase,
    } as unknown as Window & typeof globalThis
    const listener = createListener({ onTranscript: () => undefined }, win)
    listener.setPhrases([{ phrase: 'e2 to e4', boost: 3 }])
    listener.start()
    expect(instances[0]?.phrases?.[0]?.phrase).toBe('e2 to e4')
    listener.setPhrases([{ phrase: 'knight to f3', boost: 3 }])
    expect(instances[0]?.phrases?.[0]?.phrase).toBe('knight to f3')

    vi.advanceTimersByTime(29000)
    expect(instances).toHaveLength(1)
    vi.advanceTimersByTime(2000)
    expect(instances.length).toBeGreaterThan(1)

    const latest = instances.at(-1)!
    latest.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: false, length: 1, 0: { transcript: 'pawn', confidence: 1 }, item: () => ({ transcript: 'pawn', confidence: 1 }) },
        item: () => ({ isFinal: false, length: 1, 0: { transcript: 'pawn', confidence: 1 }, item: () => ({ transcript: 'pawn', confidence: 1 }) }),
      },
    } as unknown as SpeechRecognitionEvent)
    const count = instances.length
    vi.advanceTimersByTime(4000)
    expect(instances).toHaveLength(count)
    listener.stop()
    vi.useRealTimers()
  })

  it('ignores phrase errors and a throwing phrase list', () => {
    const rec = new FakeRecognition()
    Object.defineProperty(rec, 'phrases', {
      set() {
        throw new Error('no phrases')
      },
    })
    const win = {
      SpeechRecognition: function () {
        return rec
      },
      SpeechRecognitionPhrase: class {
        phrase: string
        boost: number
        constructor(phrase: string, boost = 1) {
          this.phrase = phrase
          this.boost = boost
        }
      },
    } as unknown as Window & typeof globalThis
    const listener = createListener({ onTranscript: () => undefined }, win)
    listener.setPhrases([{ phrase: 'repeat', boost: 2 }])
    listener.start()
    listener.stop()
    listener.stop()
  })
})

describe('speech phrases', () => {
  it('includes commands and legal moves', () => {
    const phrases = speechPhrases(new VoiceGame()).map((hint) => hint.phrase)
    expect(phrases).toContain('repeat')
    expect(phrases).toContain('e2 to e4')
    expect(phrases).toContain('pawn e2 to e4')
    expect(phrases).toContain('knight to f3')
    const capture = new VoiceGame()
    capture.applyUci('e2e4')
    capture.applyUci('d7d5')
    expect(speechPhrases(capture).some((hint) => hint.phrase.includes('takes'))).toBe(true)
  })
})
