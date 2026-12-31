import { describe, expect, it } from 'vitest'
import { ChessGame } from '../chess/game.ts'
import { createFakeEngine } from '../engine/fakeEngine.ts'
import { categoryCounts, gameAccuracy, moveAccuracy, reviewSummary } from './accuracy.ts'
import { analyzeGame } from './analyzeGame.ts'
import { classifyMove } from './classify.ts'
import { fenAtExplorePly, formatScore, loadExplore, pvToSan, selectExploreLine, stepExplore } from './explore.ts'
import { cpToWinPercent, scoreToWinPercent, winPercentDrop } from './winPercent.ts'

describe('win percent and classification', () => {
  it('converts scores and labels moves', () => {
    expect(cpToWinPercent(0)).toBeCloseTo(50, 0)
    expect(scoreToWinPercent({ mate: 2 }, 'white')).toBeGreaterThan(90)
    expect(scoreToWinPercent({ mate: -2 }, 'white')).toBeLessThan(10)
    expect(scoreToWinPercent({ mate: 0 }, 'black')).toBeCloseTo(50, 0)
    expect(scoreToWinPercent({ cp: 200 }, 'black')).toBeLessThan(50)
    expect(scoreToWinPercent({}, 'white')).toBeCloseTo(50, 0)
    expect(winPercentDrop(60, 40)).toBe(20)
    expect(winPercentDrop(40, 60)).toBe(0)
    expect(classifyMove({ playedUci: 'e2e4', bestUci: 'e2e4', winBefore: 50, winAfter: 50, secondBestWin: 30 })).toBe('Great')
    expect(classifyMove({ playedUci: 'e2e4', bestUci: 'e2e4', winBefore: 50, winAfter: 50 })).toBe('Best')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 49 })).toBe('Best')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 46 })).toBe('Good')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 43 })).toBe('Inaccuracy')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 38 })).toBe('Mistake')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 20 })).toBe('Blunder')
  })
})

describe('accuracy', () => {
  it('computes move and game accuracy plus category columns', () => {
    expect(moveAccuracy(50, 50)).toBe(100)
    expect(moveAccuracy(80, 20)).toBeLessThan(50)
    expect(moveAccuracy(50, 49.9)).toBeGreaterThan(90)
    const moves = [
      { ply: 1, san: 'e4', uci: 'e2e4', side: 'white' as const, label: 'Best' as const, accuracy: 100, fenBefore: '', winBefore: 50, winAfter: 52 },
      { ply: 2, san: 'e5', uci: 'e7e5', side: 'black' as const, label: 'Good' as const, accuracy: 90, fenBefore: '', winBefore: 48, winAfter: 47 },
      { ply: 3, san: 'Qh5', uci: 'd1h5', side: 'white' as const, label: 'Blunder' as const, accuracy: 20, fenBefore: '', winBefore: 52, winAfter: 20 },
    ]
    expect(gameAccuracy([], 'white', [50])).toBe(100)
    expect(gameAccuracy(moves, 'white', [50, 52, 47, 20])).toBeGreaterThan(0)
    expect(gameAccuracy(moves, 'black', [50])).toBeGreaterThan(0)
    expect(categoryCounts(moves, 'white').Best).toBe(1)
    expect(categoryCounts(moves, 'white').Blunder).toBe(1)
    const summary = reviewSummary(moves, 'white', [50, 52, 47, 20])
    expect(summary.humanCounts.Best).toBe(1)
    expect(summary.botCounts.Good).toBe(1)
    const blackHuman = reviewSummary(moves, 'black', [50, 52, 47, 20])
    expect(blackHuman.botCounts.Best).toBe(1)
  })
})

describe('analyze and explore', () => {
  it('reviews a short game and walks engine lines', async () => {
    const game = new ChessGame()
    game.applyUci('e2e4')
    game.applyUci('e7e5')
    const review = await analyzeGame(game, createFakeEngine(), 'white')
    expect(review.moves).toHaveLength(2)
    expect(review.summary.humanAccuracy).toBeGreaterThan(0)

    const explore = await loadExplore(game.cloneAtPly(0).fen(), createFakeEngine())
    expect(explore.lines.length).toBeGreaterThan(0)
    expect(fenAtExplorePly(explore)).toBe(explore.fen)
    const stepped = stepExplore(explore, 1)
    expect(fenAtExplorePly(stepped)).not.toBe(explore.fen)
    expect(stepExplore(stepped, -5).ply).toBe(0)
    expect(selectExploreLine(explore, 99).selected).toBe(explore.lines.length - 1)
    expect(selectExploreLine(explore, -3).selected).toBe(0)
    expect(pvToSan(explore.fen, explore.lines[0]!.uciMoves, 10).length).toBeGreaterThan(0)
    expect(formatScore({ multipv: 1, score: { mate: 3 }, pv: [] })).toBe('M3')
    expect(formatScore({ multipv: 1, score: { cp: 120 }, pv: [] })).toBe('+1.2')
    expect(formatScore({ multipv: 1, score: { cp: -40 }, pv: [] })).toBe('-0.4')
    expect(formatScore({ multipv: 1, score: {}, pv: [] })).toBe('0.0')
    expect(fenAtExplorePly({ ...explore, selected: 99, ply: 1 })).toBe(explore.fen)
    expect(stepExplore({ ...explore, selected: 99, ply: 0 }, 1).ply).toBe(0)
    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'
    expect(pvToSan(promoFen, ['a7a8q'])).toEqual(['a8=Q+'])
    expect(
      fenAtExplorePly({
        fen: promoFen,
        selected: 0,
        ply: 1,
        lines: [{ multipv: 1, scoreLabel: '0.0', uciMoves: ['a7a8q'], sanMoves: ['a8=Q+'] }],
      }),
    ).toContain('Q')

    const emptyEngine = {
      ...createFakeEngine(),
      async analyze() {
        return { bestMove: '', lines: [] }
      },
    }
    const sparse = await analyzeGame(game, emptyEngine, 'white')
    expect(sparse.moves[0]?.uci).toBe('e2e4')
  })
})
