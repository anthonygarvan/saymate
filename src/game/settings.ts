import { clampRating, MAX_RATING, MIN_RATING, RATING_STEP } from '../engine/strength.ts'
import { resolveSide, type Side, type SideChoice } from '../chess/types.ts'

export type GameSettings = {
  rating: number
  sideChoice: SideChoice
}

export const DEFAULT_SETTINGS: GameSettings = {
  rating: 1200,
  sideChoice: 'random',
}

export function bumpRating(rating: number, direction: 1 | -1): number {
  return clampRating(rating + direction * RATING_STEP)
}

export function startSide(settings: GameSettings, random?: () => number): Side {
  return resolveSide(settings.sideChoice, random)
}

export { MAX_RATING, MIN_RATING, RATING_STEP }
