import type { PhraseHint } from './phrases.ts'
import { createVoskListener, shouldUseVosk, voskSupported } from './voskListen.ts'

export type ListenHandlers = {
  onTranscript: (full: string, tail: string, isFinal: boolean, latestFinal: string) => void
  onError?: (message: string) => void
  onStatus?: (message: string) => void
}

export type Listener = {
  start(): void
  stop(): void
  pause(): void
  resume(): void
  setPhrases(phrases: PhraseHint[]): void
  readonly listening: boolean
}

export function speechRecognitionSupported(
  win: Window & typeof globalThis = window,
): boolean {
  return voskSupported(win)
}

export function createListener(
  handlers: ListenHandlers,
  win: Window & typeof globalThis = window,
): Listener {
  if (shouldUseVosk(win)) {
    return createVoskListener(handlers, win)
  }
  return createSilentListener()
}

function createSilentListener(): Listener {
  let wanted = false
  let paused = false
  return {
    get listening() {
      return wanted && !paused
    },
    start() {
      wanted = true
      paused = false
    },
    stop() {
      wanted = false
      paused = false
    },
    pause() {
      paused = true
    },
    resume() {
      if (!wanted) return
      paused = false
    },
    setPhrases() {},
  }
}
