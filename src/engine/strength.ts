import type { EngineLine } from './types.ts'
import { scoreToCp } from './uci.ts'

export const MIN_RATING = 500
export const MAX_RATING = 2000
export const RATING_STEP = 50
export const NATIVE_ELO_FLOOR = 1320

export function clampRating(rating: number): number {
  const stepped = Math.round(rating / RATING_STEP) * RATING_STEP
  return Math.min(MAX_RATING, Math.max(MIN_RATING, stepped))
}

export function ratingOptions(rating: number): string[] {
  const value = clampRating(rating)
  if (value >= NATIVE_ELO_FLOOR) {
    return [
      'setoption name UCI_LimitStrength value true',
      `setoption name UCI_Elo value ${value}`,
      'setoption name Skill Level value 20',
      'setoption name MultiPV value 1',
    ]
  }
  const skill = Math.max(0, Math.round(((value - MIN_RATING) / (NATIVE_ELO_FLOOR - MIN_RATING)) * 8))
  return [
    'setoption name UCI_LimitStrength value false',
    `setoption name Skill Level value ${skill}`,
    'setoption name MultiPV value 4',
  ]
}

export function weakSearchDepth(rating: number): number {
  const value = clampRating(rating)
  if (value >= NATIVE_ELO_FLOOR) return 12
  const t = (value - MIN_RATING) / (NATIVE_ELO_FLOOR - MIN_RATING)
  return Math.round(3 + t * 5)
}

export function weaknessTemperature(rating: number): number {
  const value = clampRating(rating)
  if (value >= NATIVE_ELO_FLOOR) return 0
  const t = (NATIVE_ELO_FLOOR - value) / (NATIVE_ELO_FLOOR - MIN_RATING)
  return t * 260
}

export function pickWeakMove(lines: EngineLine[], rating: number, random: () => number = Math.random): string {
  if (lines.length === 0) throw new Error('No engine lines to choose from')
  const temperature = weaknessTemperature(rating)
  if (temperature <= 0 || lines.length === 1) return lines[0]!.pv[0]!

  const scores = lines.map((line) => scoreToCp(line.score))
  const maxScore = Math.max(...scores)
  const weights = scores.map((score) => Math.exp((score - maxScore) / temperature))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let ticket = random() * total
  for (let i = 0; i < lines.length; i++) {
    ticket -= weights[i]!
    if (ticket <= 0) return lines[i]!.pv[0]!
  }
  return lines[lines.length - 1]!.pv[0]!
}

export function fullStrengthOptions(): string[] {
  return [
    'setoption name UCI_LimitStrength value false',
    'setoption name Skill Level value 20',
    'setoption name MultiPV value 1',
  ]
}
