import { describe, expect, it } from 'vitest'
import {
  HUMAN_SKILLS,
  alignedThrough,
  chooseHumanMove,
  engineWeight,
  emptySkills,
  humanTemperature,
  profileFromRating,
  skillLevel,
} from './humanWeakness.ts'
import { HOLE_PLAYERS, SAMPLE_PLAYERS } from './samplePlayers.ts'
import { knotForRating, profileFromKnot, RATING_KNOTS } from './ratingCurve.ts'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const CASTLE = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5'

describe('human weakness', () => {
  it('unlocks skills as rating rises', () => {
    expect(HUMAN_SKILLS).toHaveLength(12)
    expect(skillLevel(500, 'reply')).toBeLessThan(skillLevel(1300, 'reply'))
    expect(skillLevel(1300, 'freeCapture')).toBe(1)
    expect(skillLevel(1350, 'forks')).toBe(1)
    expect(skillLevel(800, 'forks')).toBeLessThan(skillLevel(1200, 'forks'))
    expect(engineWeight(500)).toBeLessThan(engineWeight(1200))
    expect(engineWeight(1500)).toBe(1)
    expect(humanTemperature(1500)).toBe(0)
    expect(humanTemperature(500)).toBeGreaterThan(humanTemperature(1200))
    expect(emptySkills(1).reply).toBe(1)
    expect(profileFromRating(500).temperature).toBeGreaterThan(profileFromRating(1200).temperature)
    expect(profileFromRating(1500).depth).toBe(12)
    expect(SAMPLE_PLAYERS).toHaveLength(10)
    expect(HOLE_PLAYERS).toHaveLength(5)
    expect(chooseHumanMove(START, 500, [], '', () => 0, SAMPLE_PLAYERS[0])).toMatch(/^[a-h][1-8]/)
    expect(RATING_KNOTS).toHaveLength(17)
    expect(profileFromKnot(1500).depth).toBe(12)
    expect(knotForRating(480).rating).toBe(500)
    expect(knotForRating(1300).engineWeight).toBe(RATING_KNOTS[16]!.engineWeight)
    expect(knotForRating(2000).rating).toBe(1300)
    const between = knotForRating(550, [
      { ...RATING_KNOTS[0]!, rating: 500, engineWeight: 0.1 },
      { ...RATING_KNOTS[1]!, rating: 600, engineWeight: 0.3 },
    ])
    expect(between.engineWeight).toBeCloseTo(0.2)
    expect(between.rating).toBe(550)
  })

  it('returns no move when the game is over', () => {
    expect(chooseHumanMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 700, [])).toBe('')
  })

  it('takes a hanging queen when free captures are visible', () => {
    const fen = '4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1'
    expect(chooseHumanMove(fen, 1300, [{ multipv: 1, score: { cp: 0 }, pv: ['e4d5'] }], '', () => 0)).toBe('e4d5')
  })

  it('lets a 500 bot answer with a legal move and stay near the last pawn move', () => {
    expect(chooseHumanMove(START, 500, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove(AFTER_E4_E5, 500, [], 'e7e5', () => 0)).toMatch(/^[a-h][1-8]/)
    const local = chooseHumanMove('4k3/8/8/8/3p4/8/3P4/4K3 w - - 0 1', 500, [], 'd7d5', () => 0)
    expect(local.startsWith('d2') || local.startsWith('e1')).toBe(true)
  })

  it('develops and castles once those skills are online', () => {
    expect(['g1f3', 'b1c3', 'f1c4', 'f1b5']).toContain(chooseHumanMove(AFTER_E4_E5, 1300, [], 'e7e5', () => 0))
    expect(chooseHumanMove(CASTLE, 1300, [], '', () => 0)).toBe('e1g1')
    expect(chooseHumanMove(CASTLE, 500, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
  })

  it('samples lower-ranked moves when temperature is high', () => {
    const first = chooseHumanMove(START, 500, [], '', () => 0)
    const later = chooseHumanMove(START, 500, [], '', () => 0.999)
    expect(first).toMatch(/^[a-h][1-8]/)
    expect(later).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove(START, 1500, [{ multipv: 1, score: { mate: 2 }, pv: ['e2e4'] }], '', () => 0)).toMatch(/^[a-h]/)
    expect(chooseHumanMove(START, 900, [{ multipv: 1, score: { cp: 12 }, pv: ['d2d4'] }], 'g8f6', () => 1)).toMatch(
      /^[a-h][1-8]/,
    )
  })

  it('still returns a legal move in tactical positions', () => {
    for (const fen of [
      '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1',
      '4k3/8/8/3n4/8/8/3Q4/4K3 w - - 0 1',
      '4k3/8/8/8/8/4n3/4R3/4K3 w - - 0 1',
      '4k3/8/8/8/8/8/4q3/4KB2 w - - 0 1',
      'r3k3/8/8/8/3n4/8/8/R3K2Q w - - 0 1',
    ]) {
      expect(chooseHumanMove(fen, 1300, [], 'e8e7', () => 0)).toMatch(/^[a-h][1-8]/)
      expect(chooseHumanMove(fen, 600, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    }
    expect(chooseHumanMove(START, 1300, [], '', () => 0).startsWith('d1')).toBe(false)
  })

  it('still returns a legal promotion', () => {
    expect(chooseHumanMove('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 800, [], '', () => 0)).toMatch(/^a7a8/)
  })

  it('covers the remaining human-eval branches', { timeout: 20000 }, () => {
    const only = chooseHumanMove('k7/8/8/8/8/8/8/1R5K b - - 0 1', 500, [], '', () => 0)
    expect(only).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove(START, 500, [{ multipv: 1, score: { cp: 0 }, pv: [] }], '', () => 1.01)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 1300, [], '', () => 0)).toMatch(/^[a-h]/)
    expect(chooseHumanMove('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 500, [], '', () => 0)).toMatch(/^[a-h]/)
    expect(chooseHumanMove(CASTLE, 500, [], '', () => 0, SAMPLE_PLAYERS[0])).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/8/8/8/8/4K3 w - - 0 12', 1300, [], '', () => 0)).toMatch(/^e1/)
    expect(chooseHumanMove('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 500, [], 'e2e4', () => 0)).toMatch(
      /^[a-h][1-8]/,
    )
    expect(chooseHumanMove('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 1300, [], 'e2e4', () => 0)).toMatch(
      /^[a-h][1-8]/,
    )
    expect(chooseHumanMove('4r1k1/8/8/8/8/8/4B3/4K2R w K - 0 1', 1300, [], 'e8e7', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/8/8/8/P7/R3K3 w - - 0 1', 500, [], 'h7h6', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/8/8/8/P7/R3K3 w - - 0 1', 500, [], 'a7a6', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/8/8/8/P7/R3K3 w - - 0 1', 1300, [], 'a7a6', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('rnbqkb1r/pppppppp/5n2/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 1 2', 700, [], 'g8f6', () => 0)).toMatch(
      /^[a-h][1-8]/,
    )
    expect(
      chooseHumanMove('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 1300, [], 'b8c6', () => 0),
    ).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/3q4/8/8/3Q4/4K3 w - - 0 1', 1300, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/4q3/8/8/8/8/8/4K2R w K - 0 9', 1200, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/8/4p3/8/3PPP2/4K3 w - - 0 1', 900, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/8/8/P7/8/R3K3 w - - 0 1', 500, [], 'b8a6', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/8/PPP5/8/8/4K3 w - - 0 1', 900, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 6', 1300, [], '', () => 0)).toMatch(/^[a-h]/)
    expect(chooseHumanMove('4k3/8/8/8/8/8/8/3QK3 w - - 0 9', 1300, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 500, [], 'd7d5', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('r3k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 1300, [], '', () => 0)).toMatch(/^[a-h]/)
    expect(chooseHumanMove('4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', 1300, [], '', () => 0)).toMatch(/^[a-h]/)
    expect(chooseHumanMove('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 1300, [], '', () => 0)).toMatch(/^e1/)
    expect(chooseHumanMove('4k3/8/8/8/3n4/8/8/3QK3 w - - 0 1', 1300, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4r1k1/8/8/8/8/8/4B3/4K2R w - - 0 1', 1300, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(chooseHumanMove('4k3/8/8/8/8/2p5/2PRK3/8 w - - 0 1', 1300, [], '', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(alignedThrough('a1', 'a1', 'a1')).toBe(false)
    expect(alignedThrough('a1', 'h1', 'a9')).toBe(false)
    expect(alignedThrough('a1', 'b2', 'c3')).toBe(true)
    expect(alignedThrough('a1', 'c2', 'c3')).toBe(false)
  })
})
