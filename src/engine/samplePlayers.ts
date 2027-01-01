import { emptySkills, HUMAN_SKILLS, type HumanProfile, type HumanSkill } from './humanWeakness.ts'

function skills(partial: Partial<Record<HumanSkill, number>>): Record<HumanSkill, number> {
  return { ...emptySkills(0), ...partial }
}

function player(
  id: string,
  partial: Partial<Record<HumanSkill, number>>,
  engineWeight: number,
  temperature: number,
  depth: number,
  stockfishSkill: number,
): HumanProfile {
  return { id, skills: skills(partial), engineWeight, temperature, depth, stockfishSkill }
}

const ALL_SKILLS = Object.fromEntries(HUMAN_SKILLS.map((skill) => [skill, 1])) as Record<HumanSkill, number>

/** Ten presets spanning a near-500 floor through a player just above the 1350 anchor. */
export const SAMPLE_PLAYERS: HumanProfile[] = [
  player('p01', {}, 0, 420, 1, 0),
  player('p02', {}, 0.02, 260, 1, 0),
  player('p03', { freeCapture: 0.35 }, 0.08, 210, 1, 0),
  player('p04', { freeCapture: 0.75, hanging: 0.3 }, 0.14, 170, 1, 0),
  player(
    'p05',
    { freeCapture: 1, hanging: 0.85, develop: 0.65, pawnDiscipline: 0.5, castle: 0.3, threats: 0.25 },
    0.32,
    115,
    2,
    1,
  ),
  player(
    'p06',
    {
      freeCapture: 1,
      hanging: 1,
      develop: 1,
      pawnDiscipline: 1,
      castle: 1,
      threats: 0.9,
      forks: 0.85,
      discovered: 0.75,
      pins: 0.65,
      queenPatience: 0.5,
      wholeBoard: 0.4,
    },
    0.66,
    48,
    4,
    2,
  ),
  player('p07', ALL_SKILLS, 0.86, 18, 5, 3),
  player('p08', ALL_SKILLS, 0.875, 17, 5, 3),
  player('p09', ALL_SKILLS, 0.89, 16, 5, 3),
  player('p10', ALL_SKILLS, 0.9, 15, 5, 3),
]

/** Midpoint presets for the gap between the 985 and 1309 samples. */
export const HOLE_PLAYERS: HumanProfile[] = [
  player(
    'p06',
    {
      freeCapture: 1,
      hanging: 1,
      develop: 1,
      pawnDiscipline: 1,
      castle: 1,
      threats: 0.9,
      forks: 0.85,
      discovered: 0.75,
      pins: 0.65,
      queenPatience: 0.5,
      wholeBoard: 0.4,
    },
    0.66,
    48,
    4,
    2,
  ),
  player(
    'h1',
    {
      freeCapture: 1,
      hanging: 1,
      develop: 1,
      pawnDiscipline: 1,
      castle: 1,
      threats: 0.925,
      forks: 0.8875,
      discovered: 0.8125,
      pins: 0.7375,
      queenPatience: 0.625,
      wholeBoard: 0.55,
      reply: 0.25,
    },
    0.71,
    40.5,
    4,
    2,
  ),
  player(
    'h2',
    {
      freeCapture: 1,
      hanging: 1,
      develop: 1,
      pawnDiscipline: 1,
      castle: 1,
      threats: 0.95,
      forks: 0.925,
      discovered: 0.875,
      pins: 0.825,
      queenPatience: 0.75,
      wholeBoard: 0.7,
      reply: 0.5,
    },
    0.76,
    33,
    4,
    2,
  ),
  player(
    'h3',
    {
      freeCapture: 1,
      hanging: 1,
      develop: 1,
      pawnDiscipline: 1,
      castle: 1,
      threats: 0.975,
      forks: 0.9625,
      discovered: 0.9375,
      pins: 0.9125,
      queenPatience: 0.875,
      wholeBoard: 0.85,
      reply: 0.75,
    },
    0.81,
    25.5,
    5,
    3,
  ),
  player('p07', ALL_SKILLS, 0.86, 18, 5, 3),
]

/** Earlier probe presets kept for one-off match checks. */
export const PROBE_PLAYERS: HumanProfile[] = [
  player('floor', {}, 0, 420, 1, 0),
  player('ceil-c', ALL_SKILLS, 0.86, 18, 5, 3),
  player('ceil-d', ALL_SKILLS, 0.89, 16, 5, 3),
  player('ceil-e', ALL_SKILLS, 0.9, 15, 5, 3),
  player('weak500', { freeCapture: 0.05 }, 0, 340, 1, 0),
  player('weak1300', ALL_SKILLS, 0.83, 22, 5, 3),
  player('mid500', { freeCapture: 0.09 }, 0.02, 290, 1, 0),
  player('mid1300', ALL_SKILLS, 0.86, 19, 5, 3),
  player('blend1300', ALL_SKILLS, 0.868, 18, 5, 3),
  player('nudge1300', ALL_SKILLS, 0.872, 17.4, 5, 3),
]
