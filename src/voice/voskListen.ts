import { VoskClient } from '@lichess-org/vosk-browser'
import { isE2eMode } from '../game/query.ts'
import type { ListenHandlers, Listener } from './listen.ts'
import { lastWords } from './normalize.ts'
import type { PhraseHint } from './phrases.ts'
import { chessGrammar, heardChessSpeech } from './voskGrammar.ts'

export const VOSK_MODEL_URL = '/vosk/model-en-us-0.15'
export const VOSK_WORKER_URL = '/vosk/vosk.worker.js'
export const VOSK_WASM_URL = '/vosk/vosk.wasm'

const LOAD_TIMEOUT_MS = 90_000

export type VoskResultMessage = {
  error?: string
  result: {
    text?: string
    partial?: string
  }
}

export type VoskRecognizerLike = {
  on(event: 'result' | 'partialresult' | 'error', listener: (message: VoskResultMessage) => void): void
  acceptWaveform(buffer: AudioBuffer): void
  retrieveFinalResult(): void
  remove(): void
}

export type VoskClientLike = {
  KaldiRecognizer: new (sampleRate: number, grammar?: string) => VoskRecognizerLike
  terminate(): void
}

export type VoskDeps = {
  createClient?: (options: {
    modelUrl: string
    workerUrl: string
    wasmUrl: string
    logLevel: number
  }) => Promise<VoskClientLike>
  mediaDevices?: MediaDevices
  createAudioContext?: () => AudioContext
  modelUrl?: string
  workerUrl?: string
  wasmUrl?: string
}

type AudioGraph = {
  context: AudioContext
  stream: MediaStream
  source: MediaStreamAudioSourceNode
  processor: ScriptProcessorNode
}

export type VoskProgress = {
  loaded: number
  total: number | null
}

let clientPromise: Promise<VoskClientLike> | null = null
let clientReady = false

export function voskSupported(win: Window & typeof globalThis = window): boolean {
  const audio = win.AudioContext || (win as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  return Boolean(win.Worker && audio && win.navigator?.mediaDevices?.getUserMedia)
}

export function shouldUseVosk(
  win: Window & typeof globalThis = window,
  search = win.location?.search ?? '',
): boolean {
  return !isE2eMode(search) && voskSupported(win)
}

export function resetVoskClientForTests(): void {
  clientPromise = null
  clientReady = false
}

export function isVoskReady(): boolean {
  return clientReady
}

async function defaultCreateClient(options: {
  modelUrl: string
  workerUrl: string
  wasmUrl: string
  logLevel: number
}): Promise<VoskClientLike> {
  const client = new VoskClient(options)
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('vosk-load-timeout')), LOAD_TIMEOUT_MS)
    const finish = (error?: Error) => {
      clearTimeout(timer)
      if (error) reject(error)
      else resolve()
    }
    client.addEventListener('load', (event) => {
      const detail = (event as CustomEvent<{ result: boolean }>).detail
      if (detail?.result) finish()
      else finish(new Error('vosk-load-failed'))
    })
    client.addEventListener('error', (event) => {
      const detail = (event as CustomEvent<{ error?: string }>).detail
      finish(new Error(detail?.error || 'vosk-error'))
    })
  })
  return client as unknown as VoskClientLike
}

export function loadVoskClient(deps: VoskDeps = {}): Promise<VoskClientLike> {
  if (!clientPromise) {
    const createClient = deps.createClient ?? defaultCreateClient
    clientPromise = createClient({
      modelUrl: deps.modelUrl ?? VOSK_MODEL_URL,
      workerUrl: deps.workerUrl ?? VOSK_WORKER_URL,
      wasmUrl: deps.wasmUrl ?? VOSK_WASM_URL,
      logLevel: -1,
    }).then((client) => {
      clientReady = true
      return client
    }).catch((error) => {
      clientPromise = null
      clientReady = false
      throw error
    })
  }
  return clientPromise
}

export async function downloadVoskModel(
  url = VOSK_MODEL_URL,
  onProgress?: (progress: VoskProgress) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const response = await fetchImpl(url)
  if (!response.ok) throw new Error('vosk-download-failed')
  const totalHeader = response.headers.get('Content-Length')
  const total = totalHeader ? Number(totalHeader) : null
  if (!response.body) {
    const buffer = await response.arrayBuffer()
    onProgress?.({ loaded: buffer.byteLength, total: total ?? buffer.byteLength })
    return
  }
  const reader = response.body.getReader()
  let loaded = 0
  onProgress?.({ loaded, total })
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    loaded += value.byteLength
    onProgress?.({ loaded, total })
  }
}

export async function prepareVosk(
  onProgress?: (progress: VoskProgress) => void,
  deps: VoskDeps = {},
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (!clientReady) {
    await downloadVoskModel(deps.modelUrl ?? VOSK_MODEL_URL, onProgress, fetchImpl)
  }
  await loadVoskClient(deps)
}

export function preloadVosk(
  win: Window & typeof globalThis = window,
  deps: VoskDeps = {},
): void {
  if (!shouldUseVosk(win)) return
  void prepareVosk(undefined, deps).catch(() => undefined)
}

export function createVoskListener(
  handlers: ListenHandlers,
  win: Window & typeof globalThis = window,
  deps: VoskDeps = {},
): Listener {
  let wanted = false
  let paused = false
  let starting = false
  let graph: AudioGraph | null = null
  let recognizer: VoskRecognizerLike | null = null
  let client: VoskClientLike | null = null
  let phrases: PhraseHint[] = []

  const mediaDevices = deps.mediaDevices ?? win.navigator?.mediaDevices
  const createAudioContext =
    deps.createAudioContext ??
    (() => {
      const Ctor =
        win.AudioContext ||
        (win as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) throw new Error('vosk-audio-unavailable')
      return new Ctor()
    })

  const emit = (text: string, isFinal: boolean) => {
    const heard = heardChessSpeech(text)
    if (!heard) return
    handlers.onTranscript(heard, lastWords(heard, 10), isFinal, isFinal ? heard : '')
  }

  const stopGraph = () => {
    if (recognizer) {
      try {
        recognizer.retrieveFinalResult()
      } catch {
        // The worker may already be gone.
      }
      recognizer.remove()
      recognizer = null
    }
    graph?.processor.disconnect()
    graph?.source.disconnect()
    graph?.stream.getTracks().forEach((track) => track.stop())
    void graph?.context.close()
    graph = null
  }

  const attachRecognizer = (active: VoskClientLike, context: AudioContext) => {
    recognizer?.remove()
    recognizer = new active.KaldiRecognizer(context.sampleRate, chessGrammar(phrases))
    recognizer.on('partialresult', (message) => {
      if (!wanted || paused) return
      emit(message.result.partial ?? '', false)
    })
    recognizer.on('result', (message) => {
      if (!wanted || paused) return
      emit(message.result.text ?? '', true)
    })
    recognizer.on('error', (message) => {
      handlers.onError?.(message.error || 'vosk-error')
    })
  }

  const startGraph = async () => {
    if (!mediaDevices?.getUserMedia) throw new Error('vosk-mic-unavailable')
    const stream = await mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    })
    try {
      const context = createAudioContext()
      if (context.state === 'suspended') await context.resume()
      const source = context.createMediaStreamSource(stream)
      const processor = context.createScriptProcessor(4096, 1, 1)
      processor.onaudioprocess = (event) => {
        if (!wanted || paused || !recognizer) return
        recognizer.acceptWaveform(event.inputBuffer)
      }
      source.connect(processor)
      processor.connect(context.destination)
      graph = { context, stream, source, processor }
      attachRecognizer(client!, context)
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop())
      throw error
    }
  }

  const begin = async () => {
    if (starting || graph) return
    starting = true
    handlers.onStatus?.('Loading speech model')
    try {
      client = await loadVoskClient(deps)
      if (!wanted) return
      await startGraph()
      if (!wanted) {
        stopGraph()
        return
      }
      const active = graph as AudioGraph | null
      if (paused && active) {
        active.stream.getTracks().forEach((track) => {
          track.enabled = false
        })
      }
      handlers.onStatus?.('')
    } catch (error) {
      stopGraph()
      const message = error instanceof Error ? error.message : 'vosk-start-failed'
      handlers.onError?.(message)
    } finally {
      starting = false
    }
  }

  return {
    get listening() {
      return wanted && !paused
    },
    start() {
      wanted = true
      paused = false
      void begin()
    },
    stop() {
      wanted = false
      paused = false
      stopGraph()
    },
    pause() {
      paused = true
      graph?.stream.getTracks().forEach((track) => {
        track.enabled = false
      })
    },
    resume() {
      if (!wanted) return
      paused = false
      if (graph) {
        graph.stream.getTracks().forEach((track) => {
          track.enabled = true
        })
        return
      }
      void begin()
    },
    setPhrases(next: PhraseHint[]) {
      phrases = next
      if (client && graph) attachRecognizer(client, graph.context)
    },
  }
}
