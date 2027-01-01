/** Letter names that share the English “ee” vowel and commonly swap in ASR. */
const EE_FILES = new Set(['b', 'c', 'd', 'e', 'g', 'p', 't', 'v', 'z'])

export function filesSoundAlike(heard: string, actual: string): boolean {
  if (heard === actual) return true
  return EE_FILES.has(heard) && EE_FILES.has(actual)
}

export function squaresSoundAlike(heard: string, actual: string): boolean {
  if (!/^[a-z][1-8]$/.test(heard) || !/^[a-h][1-8]$/.test(actual)) return false
  return heard[1] === actual[1] && filesSoundAlike(heard[0]!, actual[0]!)
}

export function joinSpokenSquares(text: string): string {
  return text.replace(/\b([a-z])\s+([1-8])\b/g, '$1$2')
}
