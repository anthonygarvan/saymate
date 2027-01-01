import type { HumanProfile, HumanSkill } from './humanWeakness.ts'

const NATIVE_ELO_FLOOR = 1320

function clampRating(rating: number): number {
  const stepped = Math.round(rating / 50) * 50
  return Math.min(2000, Math.max(500, stepped))
}

export type RatingKnot = {
  rating: number
  skills: Record<HumanSkill, number>
  engineWeight: number
  temperature: number
  depth: number
  stockfishSkill: number
}

/** Parameter knots fitted so each 50-point menu step tracks the Stockfish-scaled sample ratings. */
export const RATING_KNOTS: RatingKnot[] = [
  {
    rating: 500,
    skills: { freeCapture: 0.09, hanging: 0, develop: 0, pawnDiscipline: 0, castle: 0, threats: 0, forks: 0, discovered: 0, pins: 0, queenPatience: 0, wholeBoard: 0, reply: 0 },
    engineWeight: 0.02,
    temperature: 290,
    depth: 1,
    stockfishSkill: 0,
  },
  {
    rating: 550,
    skills: { freeCapture: 0.1879, hanging: 0, develop: 0, pawnDiscipline: 0, castle: 0, threats: 0, forks: 0, discovered: 0, pins: 0, queenPatience: 0, wholeBoard: 0, reply: 0 },
    engineWeight: 0.0522,
    temperature: 233.15,
    depth: 1,
    stockfishSkill: 0,
  },
  {
    rating: 600,
    skills: { freeCapture: 0.2498, hanging: 0, develop: 0, pawnDiscipline: 0, castle: 0, threats: 0, forks: 0, discovered: 0, pins: 0, queenPatience: 0, wholeBoard: 0, reply: 0 },
    engineWeight: 0.0628,
    temperature: 224.32,
    depth: 1,
    stockfishSkill: 0,
  },
  {
    rating: 650,
    skills: { freeCapture: 0.3116, hanging: 0, develop: 0, pawnDiscipline: 0, castle: 0, threats: 0, forks: 0, discovered: 0, pins: 0, queenPatience: 0, wholeBoard: 0, reply: 0 },
    engineWeight: 0.0734,
    temperature: 215.48,
    depth: 1,
    stockfishSkill: 0,
  },
  {
    rating: 700,
    skills: { freeCapture: 0.6955, hanging: 0.2591, develop: 0, pawnDiscipline: 0, castle: 0, threats: 0, forks: 0, discovered: 0, pins: 0, queenPatience: 0, wholeBoard: 0, reply: 0 },
    engineWeight: 0.1318,
    temperature: 175.45,
    depth: 1,
    stockfishSkill: 0,
  },
  {
    rating: 750,
    skills: { freeCapture: 0.8589, hanging: 0.5396, develop: 0.2831, pawnDiscipline: 0.2178, castle: 0.1307, threats: 0.1089, forks: 0, discovered: 0, pins: 0, queenPatience: 0, wholeBoard: 0, reply: 0 },
    engineWeight: 0.2184,
    temperature: 146.04,
    depth: 1,
    stockfishSkill: 0,
  },
  {
    rating: 800,
    skills: { freeCapture: 0.9747, hanging: 0.7944, develop: 0.5843, pawnDiscipline: 0.4495, castle: 0.2697, threats: 0.2247, forks: 0, discovered: 0, pins: 0, queenPatience: 0, wholeBoard: 0, reply: 0 },
    engineWeight: 0.3018,
    temperature: 120.56,
    depth: 2,
    stockfishSkill: 1,
  },
  {
    rating: 850,
    skills: { freeCapture: 1, hanging: 0.8898, develop: 0.7429, pawnDiscipline: 0.6327, castle: 0.4858, threats: 0.4225, forks: 0.2256, discovered: 0.1991, pins: 0.1725, queenPatience: 0.1327, wholeBoard: 0.1062, reply: 0 },
    engineWeight: 0.4103,
    temperature: 97.22,
    depth: 3,
    stockfishSkill: 1,
  },
  {
    rating: 900,
    skills: { freeCapture: 1, hanging: 0.9407, develop: 0.8617, pawnDiscipline: 0.8024, castle: 0.7234, threats: 0.6432, forks: 0.5142, discovered: 0.4537, pins: 0.3932, queenPatience: 0.3024, wholeBoard: 0.242, reply: 0 },
    engineWeight: 0.5257,
    temperature: 74.47,
    depth: 3,
    stockfishSkill: 2,
  },
  {
    rating: 950,
    skills: { freeCapture: 1, hanging: 0.9916, develop: 0.9805, pawnDiscipline: 0.9722, castle: 0.961, threats: 0.8638, forks: 0.8027, discovered: 0.7082, pins: 0.6138, queenPatience: 0.4722, wholeBoard: 0.3777, reply: 0 },
    engineWeight: 0.6411,
    temperature: 51.73,
    depth: 4,
    stockfishSkill: 2,
  },
  {
    rating: 1000,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.944, forks: 0.916, discovered: 0.86, pins: 0.804, queenPatience: 0.7201, wholeBoard: 0.6641, reply: 0.4401 },
    engineWeight: 0.748,
    temperature: 34.8,
    depth: 4,
    stockfishSkill: 2,
  },
  {
    rating: 1050,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9546, forks: 0.9319, discovered: 0.8864, pins: 0.841, queenPatience: 0.7728, wholeBoard: 0.7274, reply: 0.5456 },
    engineWeight: 0.7691,
    temperature: 31.64,
    depth: 4,
    stockfishSkill: 3,
  },
  {
    rating: 1100,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9651, forks: 0.9477, discovered: 0.9128, pins: 0.8779, queenPatience: 0.8255, wholeBoard: 0.7906, reply: 0.651 },
    engineWeight: 0.7902,
    temperature: 28.47,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1150,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9812, forks: 0.9719, discovered: 0.9531, pins: 0.9343, queenPatience: 0.9062, wholeBoard: 0.8874, reply: 0.8124 },
    engineWeight: 0.8225,
    temperature: 23.63,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1200,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9894, forks: 0.984, discovered: 0.9734, pins: 0.9628, queenPatience: 0.9468, wholeBoard: 0.9362, reply: 0.8936 },
    engineWeight: 0.8387,
    temperature: 21.19,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1250,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9975, forks: 0.9962, discovered: 0.9937, pins: 0.9912, queenPatience: 0.9874, wholeBoard: 0.9849, reply: 0.9748 },
    engineWeight: 0.855,
    temperature: 18.76,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1300,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 1, forks: 1, discovered: 1, pins: 1, queenPatience: 1, wholeBoard: 1, reply: 1 },
    engineWeight: 0.872,
    temperature: 17.4,
    depth: 5,
    stockfishSkill: 3,
  },
]

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function knotForRating(rating: number, knots: RatingKnot[] = RATING_KNOTS): RatingKnot {
  const value = clampRating(rating)
  if (value <= knots[0]!.rating) return knots[0]!
  for (let i = 0; i < knots.length - 1; i++) {
    const left = knots[i]!
    const right = knots[i + 1]!
    if (value >= left.rating && value <= right.rating) {
      const span = right.rating - left.rating
      const t = (value - left.rating) / span
      const skills = { ...left.skills }
      for (const skill of Object.keys(skills) as HumanSkill[]) {
        skills[skill] = lerp(left.skills[skill], right.skills[skill], t)
      }
      return {
        rating: value,
        skills,
        engineWeight: lerp(left.engineWeight, right.engineWeight, t),
        temperature: lerp(left.temperature, right.temperature, t),
        depth: Math.round(lerp(left.depth, right.depth, t)),
        stockfishSkill: Math.round(lerp(left.stockfishSkill, right.stockfishSkill, t)),
      }
    }
  }
  return knots[knots.length - 1]!
}

export function profileFromKnot(rating: number): HumanProfile {
  const value = clampRating(rating)
  if (value >= NATIVE_ELO_FLOOR) {
    const skills = { ...RATING_KNOTS[RATING_KNOTS.length - 1]!.skills }
    for (const skill of Object.keys(skills) as HumanSkill[]) skills[skill] = 1
    return {
      id: `rating-${value}`,
      skills,
      engineWeight: 1,
      temperature: 0,
      depth: 12,
      stockfishSkill: 20,
    }
  }
  const knot = knotForRating(value)
  return {
    id: `rating-${value}`,
    skills: { ...knot.skills },
    engineWeight: knot.engineWeight,
    temperature: knot.temperature,
    depth: knot.depth,
    stockfishSkill: knot.stockfishSkill,
  }
}
