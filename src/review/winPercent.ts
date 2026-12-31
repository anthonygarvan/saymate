export function cpToWinPercent(cp: number): number {
  const capped = Math.max(-1000, Math.min(1000, cp))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * capped)) - 1)
}

export function scoreToWinPercent(score: { cp?: number; mate?: number }, pov: 'white' | 'black'): number {
  let cp: number
  if (score.mate !== undefined) {
    cp = score.mate > 0 ? 1000 : score.mate < 0 ? -1000 : 0
  } else {
    cp = score.cp ?? 0
  }
  const white = cpToWinPercent(cp)
  return pov === 'white' ? white : 100 - white
}

export function winPercentDrop(before: number, after: number): number {
  return Math.max(0, before - after)
}
