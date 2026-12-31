import { lastWords } from './normalize.ts'

export type ListenHandlers = {
  onTranscript: (full: string, tail: string, isFinal: boolean, latestFinal: string) => void
  onError?: (message: string) => void
}

export type Listener = {
  start(): void
  stop(): void
  pause(): void
  resume(): void
  readonly listening: boolean
}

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

  const startRecognition = () => {
    if (!Ctor || !wanted || paused) return
    const previous = recognition
    recognition = null
    previous?.abort()
    recognition = new Ctor()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'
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
    },
    stop() {
      wanted = false
      paused = false
      recognition?.abort()
      recognition = null
    },
    pause() {
      paused = true
      recognition?.abort()
    },
    resume() {
      if (!wanted) return
      paused = false
      startRecognition()
    },
  }
}
