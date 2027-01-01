import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const voskMock = vi.hoisted(() => {
  const state = {
    mode: 'load' as 'load' | 'fail' | 'error' | 'hang',
    listeners: new Map<string, Array<(event: { detail?: unknown }) => void>>(),
  }
  class VoskClient {
    KaldiRecognizer = class {
      on() {}
      acceptWaveform() {}
      retrieveFinalResult() {}
      remove() {}
    }
    addEventListener(event: string, listener: (event: { detail?: unknown }) => void) {
      const list = state.listeners.get(event) ?? []
      list.push(listener)
      state.listeners.set(event, list)
      if (event === 'load' && state.mode === 'load') {
        queueMicrotask(() => listener({ detail: { result: true } }))
      }
      if (event === 'load' && state.mode === 'fail') {
        queueMicrotask(() => listener({ detail: { result: false } }))
      }
      if (event === 'error' && state.mode === 'error') {
        queueMicrotask(() => listener({ detail: { error: 'vosk-error' } }))
      }
      if (event === 'error' && state.mode === 'fail') {
        queueMicrotask(() => listener({ detail: {} }))
      }
    }
    terminate() {}
  }
  return { state, VoskClient }
})

vi.mock('@lichess-org/vosk-browser', () => ({
  VoskClient: voskMock.VoskClient,
}))

import { createListener, speechRecognitionSupported } from './listen.ts'
import { chessGrammar, chessWords, heardChessSpeech, spokenPhrase, spokenVariants } from './voskGrammar.ts'
import {
  createVoskListener,
  downloadVoskModel,
  isVoskReady,
  loadVoskClient,
  prepareVosk,
  preloadVosk,
  resetVoskClientForTests,
  shouldUseVosk,
  voskSupported,
  type VoskClientLike,
  type VoskRecognizerLike,
  type VoskResultMessage,
} from './voskListen.ts'

type Handler = (message: VoskResultMessage) => void

class FakeRecognizer implements VoskRecognizerLike {
  handlers = new Map<string, Handler>()
  removed = false
  accepted = 0
  on(event: 'result' | 'partialresult' | 'error', listener: Handler) {
    this.handlers.set(event, listener)
  }
  acceptWaveform() {
    this.accepted += 1
  }
  retrieveFinalResult() {
    if (this.removed) throw new Error('gone')
  }
  remove() {
    this.removed = true
  }
  emit(event: 'result' | 'partialresult' | 'error', message: VoskResultMessage) {
    this.handlers.get(event)?.(message)
  }
}

function fakeClient(recognizers: FakeRecognizer[]): VoskClientLike {
  return {
    terminate() {},
    KaldiRecognizer: class {
      constructor() {
        const rec = new FakeRecognizer()
        recognizers.push(rec)
        return rec
      }
    } as unknown as VoskClientLike['KaldiRecognizer'],
  }
}

function fakeAudio() {
  const stop = vi.fn()
  const track = { enabled: true, stop }
  const stream = { getTracks: () => [track] } as unknown as MediaStream
  const processor = {
    onaudioprocess: null as ((event: { inputBuffer: AudioBuffer }) => void) | null,
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
  const source = { connect: vi.fn(), disconnect: vi.fn() }
  const context = {
    sampleRate: 16000,
    state: 'suspended',
    destination: {},
    resume: vi.fn(async () => {
      context.state = 'running'
    }),
    close: vi.fn(async () => undefined),
    createMediaStreamSource: () => source,
    createScriptProcessor: () => processor,
  }
  return { stop, track, stream, processor, source, context }
}

function voskWindow(extra: Record<string, unknown> = {}) {
  return {
    Worker: function () {},
    AudioContext: function () {},
    navigator: { mediaDevices: { getUserMedia: async () => ({}) } },
    location: { search: '' },
    ...extra,
  } as unknown as Window & typeof globalThis
}

beforeEach(() => {
  voskMock.state.mode = 'load'
  voskMock.state.listeners.clear()
  resetVoskClientForTests()
})

afterEach(() => {
  resetVoskClientForTests()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('vosk grammar', () => {
  it('lists chess words and strips unknown tokens', () => {
    expect(chessWords()).toContain('knight')
    expect(chessWords()).toContain('[unk]')
    expect(JSON.parse(chessGrammar())).toContain('e')
    expect(spokenPhrase('e2 to e4')).toBe('e two to e four')
    expect(spokenPhrase('castles kingside')).toBe('castles king side')
    expect(spokenPhrase('castles queenside')).toBe('castles queen side')
    expect(JSON.parse(chessGrammar([{ phrase: 'e2 to e4', boost: 3 }]))).toContain('e two to e four')
    expect(JSON.parse(chessGrammar([{ phrase: 'e2 to e4', boost: 3 }]))).toContain('echo two to echo four')
    expect(JSON.parse(chessGrammar([{ phrase: 'e2 to e4', boost: 3 }]))).toContain('echo two to e four')
    expect(chessWords()).toContain('echo')
    expect(chessWords()).toContain('delta')
    expect(spokenVariants('e2 to e4')).toContain('echo two to echo four')
    expect(spokenVariants('repeat')).toEqual(['repeat'])
    expect(spokenVariants('   ')).toEqual([])
    expect(JSON.parse(chessGrammar([{ phrase: '   ', boost: 1 }]))).not.toContain('')
    expect(JSON.parse(chessGrammar([{ phrase: 'pawn', boost: 2 }, { phrase: 'e2 to e4', boost: 3 }]))).not.toContain('pawn')
    expect(JSON.parse(chessGrammar([{ phrase: 'repeat', boost: 2 }]))).toContain('repeat')
    expect(JSON.parse(chessGrammar())).toContain('undo last move')
    expect(chessWords()).toContain('undo')
    expect(heardChessSpeech('[unk] e two [unk]')).toBe('e two')
    expect(heardChessSpeech('[unk]')).toBe('')
  })
})

describe('vosk support', () => {
  it('detects browser capabilities and skips e2e mode', () => {
    expect(voskSupported({} as Window & typeof globalThis)).toBe(false)
    const win = voskWindow()
    expect(voskSupported(win)).toBe(true)
    expect(shouldUseVosk(win)).toBe(true)
    expect(shouldUseVosk(win, '?e2e=1')).toBe(false)
    expect(speechRecognitionSupported(win)).toBe(true)
    expect(speechRecognitionSupported()).toBe(voskSupported())
  })
})

describe('vosk listener', () => {
  it('loads the model, streams chess speech, and pauses the microphone', async () => {
    const recognizers: FakeRecognizer[] = []
    const audio = fakeAudio()
    const events: string[] = []
    const listener = createVoskListener(
      {
        onTranscript: (_full, _tail, isFinal, latest) => events.push(`${isFinal}:${latest}`),
        onStatus: (message) => events.push(`status:${message}`),
        onError: (message) => events.push(message),
      },
      window,
      {
        createClient: async () => fakeClient(recognizers),
        mediaDevices: { getUserMedia: async () => audio.stream } as unknown as MediaDevices,
        createAudioContext: () => audio.context as unknown as AudioContext,
      },
    )

    listener.start()
    await vi.waitFor(() => expect(recognizers).toHaveLength(1))
    expect(audio.context.resume).toHaveBeenCalled()
    expect(listener.listening).toBe(true)

    const rec = recognizers[0]!
    rec.emit('partialresult', { result: { partial: 'e two' } })
    rec.emit('result', { result: { text: 'e two to e four' } })
    rec.emit('result', { result: { text: '[unk]' } })
    rec.emit('partialresult', { result: {} })
    rec.emit('result', { result: {} })
    rec.emit('error', { result: {}, error: 'vosk-error' })
    rec.emit('error', { result: {} })
    expect(events).toContain('false:')
    expect(events).toContain('true:e two to e four')
    expect(events).toContain('vosk-error')

    audio.processor.onaudioprocess?.({ inputBuffer: {} as AudioBuffer })
    expect(rec.accepted).toBe(1)

    listener.pause()
    expect(listener.listening).toBe(false)
    expect(audio.track.enabled).toBe(false)
    rec.emit('partialresult', { result: { partial: 'repeat' } })
    rec.emit('result', { result: { text: 'repeat' } })
    audio.processor.onaudioprocess?.({ inputBuffer: {} as AudioBuffer })
    expect(rec.accepted).toBe(1)

    listener.setPhrases([{ phrase: 'repeat', boost: 2 }])
    expect(recognizers.length).toBeGreaterThan(1)

    listener.resume()
    expect(audio.track.enabled).toBe(true)
    listener.stop()
    rec.emit('partialresult', { result: { partial: 'repeat' } })
    rec.emit('result', { result: { text: 'repeat' } })
    audio.processor.onaudioprocess?.({ inputBuffer: {} as AudioBuffer })
    listener.resume()
    expect(listener.listening).toBe(false)
  })

  it('reports load and microphone failures', async () => {
    const errors: string[] = []
    const failing = createVoskListener(
      { onTranscript: () => undefined, onError: (message) => errors.push(message) },
      window,
      {
        createClient: async () => {
          throw new Error('vosk-load-failed')
        },
      },
    )
    failing.start()
    await vi.waitFor(() => expect(errors).toContain('vosk-load-failed'))
    resetVoskClientForTests()

    const noMic = createVoskListener(
      { onTranscript: () => undefined, onError: (message) => errors.push(message) },
      { navigator: {} } as Window & typeof globalThis,
      { createClient: async () => fakeClient([]) },
    )
    noMic.start()
    await vi.waitFor(() => expect(errors).toContain('vosk-mic-unavailable'))
    resetVoskClientForTests()

    const audio = fakeAudio()
    const broken = createVoskListener(
      { onTranscript: () => undefined, onError: (message) => errors.push(message) },
      window,
      {
        createClient: async () => fakeClient([]),
        mediaDevices: { getUserMedia: async () => audio.stream } as unknown as MediaDevices,
        createAudioContext: () => {
          throw new Error('vosk-audio-unavailable')
        },
      },
    )
    broken.start()
    await vi.waitFor(() => expect(errors).toContain('vosk-audio-unavailable'))
    expect(audio.stop).toHaveBeenCalled()
    resetVoskClientForTests()

    const thrown = createVoskListener(
      { onTranscript: () => undefined, onError: (message) => errors.push(message) },
      window,
      {
        createClient: async () => {
          throw 'nope'
        },
      },
    )
    thrown.start()
    await vi.waitFor(() => expect(errors).toContain('vosk-start-failed'))
  })

  it('closes the microphone if listening stops while the graph is starting', async () => {
    const audio = fakeAudio()
    let releaseMic: ((stream: MediaStream) => void) | null = null
    const listener = createVoskListener(
      { onTranscript: () => undefined },
      window,
      {
        createClient: async () => fakeClient([]),
        mediaDevices: {
          getUserMedia: () =>
            new Promise<MediaStream>((resolve) => {
              releaseMic = resolve
            }),
        } as unknown as MediaDevices,
        createAudioContext: () => audio.context as unknown as AudioContext,
      },
    )
    listener.start()
    await vi.waitFor(() => expect(releaseMic).not.toBeNull())
    listener.stop()
    releaseMic!(audio.stream)
    await vi.waitFor(() => expect(audio.stop).toHaveBeenCalled())
    expect(listener.listening).toBe(false)
  })

  it('stops a load that finishes after the listener is closed', async () => {
    let release: (client: VoskClientLike) => void = () => undefined
    const pending = new Promise<VoskClientLike>((resolve) => {
      release = resolve
    })
    const listener = createVoskListener(
      { onTranscript: () => undefined },
      window,
      { createClient: () => pending },
    )
    listener.start()
    listener.stop()
    release(fakeClient([]))
    await pending
    await Promise.resolve()
    expect(listener.listening).toBe(false)
  })

  it('pauses if the microphone opens after pause, and restarts on resume', async () => {
    let release: (client: VoskClientLike) => void = () => undefined
    const pending = new Promise<VoskClientLike>((resolve) => {
      release = resolve
    })
    const audio = fakeAudio()
    audio.context.state = 'running'
    const recognizers: FakeRecognizer[] = []
    const listener = createVoskListener(
      { onTranscript: () => undefined },
      window,
      {
        createClient: () => pending,
        mediaDevices: { getUserMedia: async () => audio.stream } as unknown as MediaDevices,
        createAudioContext: () => audio.context as unknown as AudioContext,
      },
    )
    listener.start()
    listener.pause()
    release(fakeClient(recognizers))
    await vi.waitFor(() => expect(audio.track.enabled).toBe(false))
    listener.stop()

    resetVoskClientForTests()
    const again = createVoskListener(
      { onTranscript: () => undefined },
      window,
      {
        createClient: async () => fakeClient(recognizers),
        mediaDevices: { getUserMedia: async () => audio.stream } as unknown as MediaDevices,
        createAudioContext: () => audio.context as unknown as AudioContext,
      },
    )
    again.start()
    await vi.waitFor(() => expect(again.listening).toBe(true))
    again.stop()
    again.resume()
    again.start()
    again.pause()
    again.resume()
    await vi.waitFor(() => expect(again.listening).toBe(true))
    again.stop()
  })

  it('reuses one model load and preloads only when Vosk can run', async () => {
    const createClient = vi.fn(async () => fakeClient([]))
    await loadVoskClient({ createClient, modelUrl: '/model', workerUrl: '/worker', wasmUrl: '/wasm' })
    await loadVoskClient({ createClient })
    expect(createClient).toHaveBeenCalledTimes(1)

    resetVoskClientForTests()
    preloadVosk({} as Window & typeof globalThis)
    preloadVosk(voskWindow({ webkitAudioContext: function () {}, AudioContext: undefined }), {
      createClient: async () => {
        throw new Error('offline')
      },
    })
    await Promise.resolve()
  })

  it('covers the default audio context and a retrieve failure', async () => {
    const recognizers: FakeRecognizer[] = []
    const audio = fakeAudio()
    class FakeAudioContext {
      sampleRate = 16000
      state = 'running'
      destination = {}
      resume = async () => undefined
      close = async () => undefined
      createMediaStreamSource() {
        return audio.source
      }
      createScriptProcessor() {
        return audio.processor
      }
    }
    const listener = createVoskListener(
      { onTranscript: () => undefined },
      {
        AudioContext: FakeAudioContext,
        navigator: { mediaDevices: { getUserMedia: async () => audio.stream } },
      } as unknown as Window & typeof globalThis,
      {
        createClient: async () => fakeClient(recognizers),
        mediaDevices: { getUserMedia: async () => audio.stream } as unknown as MediaDevices,
      },
    )
    listener.start()
    await vi.waitFor(() => expect(recognizers).toHaveLength(1))
    recognizers[0]!.removed = true
    listener.stop()

    const missing = createVoskListener(
      { onTranscript: () => undefined, onError: () => undefined },
      {
        navigator: { mediaDevices: { getUserMedia: async () => audio.stream } },
      } as unknown as Window & typeof globalThis,
      {
        createClient: async () => fakeClient([]),
        mediaDevices: { getUserMedia: async () => audio.stream } as unknown as MediaDevices,
      },
    )
    missing.start()
    await Promise.resolve()
    missing.stop()
  })

  it('loads through the default Vosk client and surfaces load failures', async () => {
    await loadVoskClient()
    resetVoskClientForTests()

    voskMock.state.mode = 'fail'
    await expect(loadVoskClient()).rejects.toThrow(/vosk-load-failed|vosk-error/)
    resetVoskClientForTests()

    voskMock.state.mode = 'error'
    await expect(loadVoskClient()).rejects.toThrow('vosk-error')
    resetVoskClientForTests()

    voskMock.state.mode = 'hang'
    vi.useFakeTimers()
    const pending = loadVoskClient()
    const assertion = expect(pending).rejects.toThrow('vosk-load-timeout')
    await vi.advanceTimersByTimeAsync(90_000)
    await assertion
  })
})

describe('vosk download', () => {
  it('reports download progress and load readiness', async () => {
    const chunks = [new Uint8Array([1, 2]), new Uint8Array([3])]
    const fetchImpl = vi.fn(async () => {
      return {
        ok: true,
        headers: { get: (name: string) => (name === 'Content-Length' ? '3' : null) },
        body: {
          getReader: () => ({
            read: async () => {
              const value = chunks.shift()
              return value ? { done: false, value } : { done: true, value: undefined }
            },
          }),
        },
      } as unknown as Response
    })
    const seen: number[] = []
    await downloadVoskModel('/model', (progress) => seen.push(progress.loaded), fetchImpl)
    expect(seen).toEqual([0, 2, 3])

    const bare = vi.fn(async () => {
      return {
        ok: true,
        headers: { get: () => null },
        body: null,
        arrayBuffer: async () => new Uint8Array([9, 9]).buffer,
      } as unknown as Response
    })
    const bareProgress: Array<number | null> = []
    await downloadVoskModel('/model', (progress) => bareProgress.push(progress.total), bare)
    expect(bareProgress).toEqual([2])

    await expect(
      downloadVoskModel('/missing', undefined, async () => ({ ok: false }) as Response),
    ).rejects.toThrow('vosk-download-failed')

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        headers: { get: () => null },
        body: null,
        arrayBuffer: async () => new Uint8Array([1]).buffer,
      })),
    )
    await downloadVoskModel()
    resetVoskClientForTests()
    await prepareVosk(undefined, { createClient: async () => fakeClient([]) })
    expect(isVoskReady()).toBe(true)
    resetVoskClientForTests()

    expect(isVoskReady()).toBe(false)
    await prepareVosk(undefined, { createClient: async () => fakeClient([]) }, fetchImpl)
    expect(isVoskReady()).toBe(true)
    const fetches = fetchImpl.mock.calls.length
    await prepareVosk(undefined, { createClient: async () => fakeClient([]) }, fetchImpl)
    expect(fetchImpl.mock.calls.length).toBe(fetches)
  })
})

describe('local listener', () => {
  it('reports load failures and uses a silent listener when Vosk is skipped', async () => {
    voskMock.state.mode = 'error'
    const errors: string[] = []
    const lonely = createListener(
      { onTranscript: () => undefined, onError: (message) => errors.push(message) },
      voskWindow(),
    )
    lonely.start()
    await vi.waitFor(() => expect(errors.length).toBeGreaterThan(0))
    lonely.stop()

    const silent = createListener(
      { onTranscript: () => undefined },
      voskWindow({ location: { search: '?e2e=1' } }),
    )
    silent.start()
    expect(silent.listening).toBe(true)
    silent.pause()
    expect(silent.listening).toBe(false)
    silent.resume()
    silent.setPhrases([{ phrase: 'repeat', boost: 2 }])
    silent.stop()
    silent.resume()
    expect(silent.listening).toBe(false)
  })

  it('uses the local listener when Vosk can start', async () => {
    const listener = createListener({ onTranscript: () => undefined }, voskWindow())
    listener.start()
    expect(listener.listening).toBe(true)
    listener.pause()
    listener.resume()
    listener.setPhrases([])
    listener.stop()
    listener.resume()
    const fallbackWindow = createListener({ onTranscript: () => undefined })
    fallbackWindow.start()
    fallbackWindow.stop()
  })
})
