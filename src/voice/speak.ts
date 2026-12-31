export type Speaker = {
  speak(text: string): Promise<void>
  cancel(): void
}

export function createSpeaker(synth: SpeechSynthesis | undefined = globalThis.speechSynthesis): Speaker {
  return {
    speak(text: string) {
      return new Promise((resolve) => {
        if (!synth || !text) {
          resolve()
          return
        }
        synth.cancel()
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.rate = 1
        utterance.onend = () => resolve()
        utterance.onerror = () => resolve()
        synth.speak(utterance)
      })
    },
    cancel() {
      synth?.cancel()
    },
  }
}
