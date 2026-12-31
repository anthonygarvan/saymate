import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})

class FakeUtterance {
  text: string
  rate = 1
  onend: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  constructor(text: string) {
    this.text = text
  }
}

if (typeof globalThis.SpeechSynthesisUtterance === 'undefined') {
  globalThis.SpeechSynthesisUtterance = FakeUtterance as unknown as typeof SpeechSynthesisUtterance
}
