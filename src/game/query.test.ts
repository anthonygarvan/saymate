import { describe, expect, it } from 'vitest'
import { isE2eMode, isRandomTestGame } from './query.ts'

describe('query flags', () => {
  it('detects the random test game and e2e params', () => {
    expect(isRandomTestGame('?randomTestGame=true')).toBe(true)
    expect(isRandomTestGame('randomTestGame=true')).toBe(true)
    expect(isRandomTestGame('?randomTestGame=false')).toBe(false)
    expect(isRandomTestGame('')).toBe(false)
    expect(isE2eMode('?e2e=1')).toBe(true)
    expect(isE2eMode('e2e=1&randomTestGame=true')).toBe(true)
    expect(isE2eMode('?e2e=0')).toBe(false)
    expect(isE2eMode('')).toBe(false)
  })
})
