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
    skills: { freeCapture: 0.9955, hanging: 0.9191, develop: 0.8226, pawnDiscipline: 0.7543, castle: 0.6633, threats: 0.5912, forks: 0.4527, discovered: 0.4033, pins: 0.3539, queenPatience: 0.2798, wholeBoard: 0.2305, reply: 0.033 },
    engineWeight: 0.5025,
    temperature: 79.7117,
    depth: 3,
    stockfishSkill: 2,
  },
  {
    rating: 550,
    skills: { freeCapture: 0.9976, hanging: 0.9415, develop: 0.8697, pawnDiscipline: 0.8179, castle: 0.7489, threats: 0.678, forks: 0.5649, discovered: 0.5112, pins: 0.4575, queenPatience: 0.377, wholeBoard: 0.3234, reply: 0.1086 },
    engineWeight: 0.5595,
    temperature: 69.0216,
    depth: 3,
    stockfishSkill: 2,
  },
  {
    rating: 600,
    skills: { freeCapture: 0.9997, hanging: 0.964, develop: 0.9168, pawnDiscipline: 0.8815, castle: 0.8346, threats: 0.7649, forks: 0.6772, discovered: 0.6192, pins: 0.5612, queenPatience: 0.4742, wholeBoard: 0.4163, reply: 0.1843 },
    engineWeight: 0.6165,
    temperature: 58.3315,
    depth: 3,
    stockfishSkill: 2,
  },
  {
    rating: 650,
    skills: { freeCapture: 0.9999, hanging: 0.9722, develop: 0.9355, pawnDiscipline: 0.908, castle: 0.8715, threats: 0.8046, forks: 0.7301, discovered: 0.6723, pins: 0.6146, queenPatience: 0.528, wholeBoard: 0.4703, reply: 0.2393 },
    engineWeight: 0.6454,
    temperature: 53.1336,
    depth: 3,
    stockfishSkill: 2,
  },
  {
    rating: 700,
    skills: { freeCapture: 1, hanging: 0.9804, develop: 0.9542, pawnDiscipline: 0.9346, castle: 0.9084, threats: 0.8444, forks: 0.783, discovered: 0.7255, pins: 0.668, queenPatience: 0.5818, wholeBoard: 0.5243, reply: 0.2944 },
    engineWeight: 0.6744,
    temperature: 47.9357,
    depth: 3,
    stockfishSkill: 2,
  },
  {
    rating: 750,
    skills: { freeCapture: 1, hanging: 0.9865, develop: 0.9684, pawnDiscipline: 0.9549, castle: 0.9369, threats: 0.8764, forks: 0.8258, discovered: 0.7698, pins: 0.7138, queenPatience: 0.6298, wholeBoard: 0.5738, reply: 0.3496 },
    engineWeight: 0.6993,
    temperature: 43.552,
    depth: 4,
    stockfishSkill: 2,
  },
  {
    rating: 800,
    skills: { freeCapture: 1, hanging: 0.9926, develop: 0.9827, pawnDiscipline: 0.9753, castle: 0.9654, threats: 0.9083, forks: 0.8687, discovered: 0.8141, pins: 0.7596, queenPatience: 0.6778, wholeBoard: 0.6232, reply: 0.4049 },
    engineWeight: 0.7242,
    temperature: 39.1683,
    depth: 4,
    stockfishSkill: 2,
  },
  {
    rating: 850,
    skills: { freeCapture: 1, hanging: 0.9949, develop: 0.9882, pawnDiscipline: 0.9831, castle: 0.9763, threats: 0.9246, forks: 0.8911, discovered: 0.8411, pins: 0.7911, queenPatience: 0.7161, wholeBoard: 0.6661, reply: 0.466 },
    engineWeight: 0.7417,
    temperature: 36.2897,
    depth: 4,
    stockfishSkill: 2,
  },
  {
    rating: 900,
    skills: { freeCapture: 1, hanging: 0.9973, develop: 0.9936, pawnDiscipline: 0.9909, castle: 0.9872, threats: 0.9409, forks: 0.9136, discovered: 0.8681, pins: 0.8226, queenPatience: 0.7544, wholeBoard: 0.709, reply: 0.527 },
    engineWeight: 0.7592,
    temperature: 33.4112,
    depth: 4,
    stockfishSkill: 2,
  },
  {
    rating: 950,
    skills: { freeCapture: 1, hanging: 0.9982, develop: 0.9959, pawnDiscipline: 0.9941, castle: 0.9918, threats: 0.952, forks: 0.9294, discovered: 0.8902, pins: 0.851, queenPatience: 0.7922, wholeBoard: 0.7529, reply: 0.596 },
    engineWeight: 0.7752,
    temperature: 30.9068,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1000,
    skills: { freeCapture: 1, hanging: 0.9992, develop: 0.9982, pawnDiscipline: 0.9974, castle: 0.9963, threats: 0.9631, forks: 0.9453, discovered: 0.9123, pins: 0.8794, queenPatience: 0.8299, wholeBoard: 0.7969, reply: 0.665 },
    engineWeight: 0.7912,
    temperature: 28.4024,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1050,
    skills: { freeCapture: 1, hanging: 0.9996, develop: 0.9991, pawnDiscipline: 0.9987, castle: 0.9982, threats: 0.9736, forks: 0.9607, discovered: 0.9362, pins: 0.9118, queenPatience: 0.875, wholeBoard: 0.8506, reply: 0.7526 },
    engineWeight: 0.8096,
    temperature: 25.5959,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1100,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9841, forks: 0.976, discovered: 0.9601, pins: 0.9441, queenPatience: 0.9202, wholeBoard: 0.9042, reply: 0.8403 },
    engineWeight: 0.828,
    temperature: 22.7894,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1150,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9905, forks: 0.9856, discovered: 0.9761, pins: 0.9666, queenPatience: 0.9522, wholeBoard: 0.9427, reply: 0.9044 },
    engineWeight: 0.8409,
    temperature: 20.866,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1200,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9969, forks: 0.9952, discovered: 0.9921, pins: 0.989, queenPatience: 0.9842, wholeBoard: 0.9811, reply: 0.9685 },
    engineWeight: 0.8537,
    temperature: 18.9426,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1250,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 0.9985, forks: 0.9976, discovered: 0.9961, pins: 0.9945, queenPatience: 0.9921, wholeBoard: 0.9906, reply: 0.9842 },
    engineWeight: 0.8645,
    temperature: 17.3185,
    depth: 5,
    stockfishSkill: 3,
  },
  {
    rating: 1300,
    skills: { freeCapture: 1, hanging: 1, develop: 1, pawnDiscipline: 1, castle: 1, threats: 1, forks: 1, discovered: 1, pins: 1, queenPatience: 1, wholeBoard: 1, reply: 1 },
    engineWeight: 0.8753,
    temperature: 15.6945,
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

