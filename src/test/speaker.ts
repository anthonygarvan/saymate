import type { Speaker } from '../voice/speak.ts'

export function silentSpeaker(): Speaker & { lines: string[] } {
  const lines: string[] = []
  return {
    lines,
    async speak(text: string) {
      lines.push(text)
    },
    cancel() {},
  }
}
