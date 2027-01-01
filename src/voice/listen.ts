import { lastWords } from './normalize.ts'
import type { PhraseHint } from './phrases.ts'

export type ListenHandlers = {
  onTranscript: (full: string, tail: string, isFinal: boolean, latestFinal: string) => void
  onError?: (message: string) => void
}

export type Listener = {
  start(): void
  stop(): void
  pause(): void
  resume(): void
  setPhrases(phrases: PhraseHint[]): void
  readonly listening: boolean
}

const IDLE_MS = 5000
const REFRESH_MS = 30000

export function speechRecognitionSupported(
  win: Window & typeof globalThis = window,
): boolean {
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition)
}

export function createListener(
  handlers: ListenHandlers,
  win: Window & typeof globalThis = window,
): Listener {
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition
  let recognition: SpeechRecognition | null = null
  let wanted = false
  let paused = false
  let committed = ''
  let phrases: PhraseHint[] = []
  let lastHeard = 0
  let lastStarted = 0
  let watch: ReturnType<typeof setInterval> | null = null

  const applyPhrases = (active: SpeechRecognition) => {
    const Phrase = win.SpeechRecognitionPhrase
    if (!Phrase || phrases.length === 0) return
    try {
      active.phrases = phrases.map((hint) => new Phrase(hint.phrase, hint.boost))
    } catch {
      // Phrase biasing is optional. Recognition still works without it.
    }
  }

  const stopWatch = () => {
    if (watch === null) return
    clearInterval(watch)
    watch = null
  }

  const startWatch = () => {
    if (watch !== null) return
    watch = setInterval(() => {
      const now = Date.now()
      if (now - lastHeard < IDLE_MS || now - lastStarted < REFRESH_MS) return
      startRecognition()
    }, 1000)
  }

  const startRecognition = () => {
    if (!Ctor || !wanted || paused) return
    const previous = recognition
    recognition = null
    previous?.abort()
    recognition = new Ctor()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'
    applyPhrases(recognition)
    lastStarted = Date.now()
    lastHeard = lastStarted
    recognition.onresult = (event) => {
      let interim = ''
      let finalChunk = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!
        const text = result[0]?.transcript ?? ''
        if (result.isFinal) finalChunk += `${text} `
        else interim += text
      }
      if (finalChunk) committed = `${committed} ${finalChunk}`.trim()
      const full = `${committed} ${interim}`.trim()
      if (full) lastHeard = Date.now()
      handlers.onTranscript(full, lastWords(full, 10), Boolean(finalChunk) && !interim, finalChunk.trim())
    }
    recognition.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return
      handlers.onError?.(event.error)
    }
    const active = recognition
    recognition.onend = () => {
      if (wanted && !paused && recognition === active) {
        try {
          active.start()
        } catch {
          startRecognition()
        }
      }
    }
    try {
      recognition.start()
    } catch {
      handlers.onError?.('speech-start-failed')
    }
  }

  return {
    get listening() {
      return wanted && !paused
    },
    start() {
      wanted = true
      paused = false
      committed = ''
      startRecognition()
      startWatch()
    },
    stop() {
      wanted = false
      paused = false
      stopWatch()
      recognition?.abort()
      recognition = null
    },
    pause() {
      paused = true
      stopWatch()
      recognition?.abort()
    },
    resume() {
      if (!wanted) return
      paused = false
      startRecognition()
      startWatch()
    },
    setPhrases(next) {
      phrases = next
      if (recognition) applyPhrases(recognition)
    },
  }
}
