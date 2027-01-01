import { describe, expect, it } from 'vitest'
import { ChessGame } from '../chess/game.ts'
import { createFakeEngine } from '../engine/fakeEngine.ts'
import { categoryCounts, gameAccuracy, moveAccuracy, reviewSummary } from './accuracy.ts'
import { analyzeGame } from './analyzeGame.ts'
import { classifyMove } from './classify.ts'
import { isSacrifice } from './sacrifice.ts'
import { activeExploreLine, fenAtExplorePly, formatScore, jumpExplore, loadExplore, pvToSan, selectExploreLine, stepExplore } from './explore.ts'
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
    // Chess.com cutoffs: 0.02 / 0.05 / 0.10 / 0.20 expected points, i.e. 2 / 5 / 10 / 20 win%.
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 48 })).toBe('Excellent')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 45 })).toBe('Good')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 40 })).toBe('Inaccuracy')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 30 })).toBe('Mistake')
    expect(classifyMove({ playedUci: 'd2d4', bestUci: 'e2e4', winBefore: 50, winAfter: 29 })).toBe('Blunder')
  })
})

describe('brilliant moves', () => {
  const play = (fen: string, uci: string) => new ChessGame(fen).applyUci(uci)

  it('spots offered material but not trades, defended pieces, or promotions', () => {
    const italian = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1'
    expect(isSacrifice(play(italian, 'c4f7'))).toBe(true)
    expect(isSacrifice(play(italian, 'd2d3'))).toBe(false)
    // Knight takes a knight and is recaptured: an even trade.
    expect(isSacrifice(play('4k3/2p5/3n4/8/4N3/8/8/4K3 w - - 0 1', 'e4d6'))).toBe(false)
    // A defended pawn push costs nothing.
    expect(isSacrifice(play('3rk3/2p5/8/8/8/8/3P4/3RK3 w - - 0 1', 'd2d4'))).toBe(false)
    // A defended rook is still lost when a pawn can take it, whichever attacker is listed first.
    expect(isSacrifice(play('4k3/2p5/7r/8/8/3R4/8/3RK3 w - - 0 1', 'd3d6'))).toBe(true)
    expect(isSacrifice(play('3rk3/2p5/8/8/8/3R4/8/3RK3 w - - 0 1', 'd3d6'))).toBe(true)
    expect(isSacrifice(play('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q'))).toBe(false)
  })

  it('needs a sound sacrifice that was a real choice', () => {
    const base = { playedUci: 'c4f7', bestUci: 'c4f7', winBefore: 70, winAfter: 70, secondBestWin: 55, sacrifice: true }
    expect(classifyMove(base)).toBe('Brilliant')
    expect(classifyMove({ ...base, sacrifice: false, secondBestWin: 50 })).toBe('Great')
    expect(classifyMove({ ...base, sacrifice: false })).toBe('Best')
    expect(classifyMove({ ...base, winBefore: 30, winAfter: 30, secondBestWin: 25 })).toBe('Best')
    expect(classifyMove({ ...base, winBefore: 97, winAfter: 97, secondBestWin: 95 })).toBe('Best')
    expect(classifyMove({ ...base, secondBestWin: undefined })).toBe('Best')
    expect(classifyMove({ ...base, bestUci: 'e1g1', winAfter: 68, secondBestWin: 55 })).toBe('Brilliant')
    expect(classifyMove({ ...base, bestUci: 'e1g1', winAfter: 40 })).toBe('Blunder')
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
    const fake = createFakeEngine()
    let analyzeCalls = 0
    const counting = {
      ...fake,
      async analyze(fen: string, options?: { depth?: number; movetime?: number; multipv?: number }) {
        analyzeCalls += 1
        expect(options?.multipv).toBe(2)
        return fake.analyze(fen, options)
      },
    }
    const progress: Array<{ done: number; total: number }> = []
    const review = await analyzeGame(game, counting, 'white', (entry) => progress.push(entry))
    expect(review.moves).toHaveLength(2)
    expect(analyzeCalls).toBe(3)
    expect(progress.at(-1)).toEqual({ done: 3, total: 3 })
    expect(review.summary.humanAccuracy).toBeGreaterThan(0)

    const mate = new ChessGame()
    mate.applyUci('f2f3')
    mate.applyUci('e7e5')
    mate.applyUci('g2g4')
    mate.applyUci('d8h4')
    const mateReview = await analyzeGame(mate, createFakeEngine(), 'white')
    expect(mateReview.moves).toHaveLength(4)
    expect(mateReview.winPercents.at(-1)).toBe(0)

    const blackMated = new ChessGame('r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4')
    expect(blackMated.isCheckmate()).toBe(true)
    const blackMateReview = await analyzeGame(blackMated, createFakeEngine(), 'black')
    expect(blackMateReview.winPercents).toEqual([100])

    const stalemate = new ChessGame('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1')
    expect(stalemate.isDraw()).toBe(true)
    const stalemateReview = await analyzeGame(stalemate, createFakeEngine(), 'white')
    expect(stalemateReview.winPercents).toEqual([50])

    const drawn = new ChessGame()
    const drawnReview = await analyzeGame(drawn, createFakeEngine(), 'black')
    expect(drawnReview.moves).toHaveLength(0)
    expect(drawnReview.winPercents).toHaveLength(1)

    const scored = {
      ...createFakeEngine(),
      async analyze(fen: string) {
        const turn = fen.split(' ')[1]
        return {
          bestMove: turn === 'w' ? 'e2e4' : '',
          lines: [
            { multipv: 1, score: { mate: 3 }, pv: turn === 'w' ? ['e2e4'] : ['e7e5'] },
            { multipv: 2, score: { cp: 40 }, pv: ['d2d4'] },
          ],
        }
      },
    }
    const scoredReview = await analyzeGame(game, scored, 'white')
    expect(scoredReview.moves[0]?.winBefore).toBeGreaterThan(90)
    expect(scoredReview.moves[1]?.winBefore).toBeGreaterThan(90)

    const pvOnly = {
      ...createFakeEngine(),
      async analyze() {
        return { bestMove: '', lines: [{ multipv: 1, score: { cp: 10 }, pv: ['e2e4'] }] }
      },
    }
    const pvReview = await analyzeGame(game, pvOnly, 'white')
    expect(pvReview.moves[0]?.label).toBe('Best')

    const emptyScore = {
      ...createFakeEngine(),
      async analyze(fen: string) {
        return {
          bestMove: fen.split(' ')[1] === 'w' ? 'e2e4' : 'e7e5',
          lines: [{ multipv: 1, score: {}, pv: [fen.split(' ')[1] === 'w' ? 'e2e4' : 'e7e5'] }],
        }
      },
    }
    const emptyScoreReview = await analyzeGame(game, emptyScore, 'white')
    expect(emptyScoreReview.moves[1]?.winBefore).toBeCloseTo(50, 0)

    const explore = await loadExplore(game.cloneAtPly(0).fen(), createFakeEngine())
    expect(explore.lines.length).toBeGreaterThan(0)
    const played = await loadExplore(game.cloneAtPly(0).fen(), createFakeEngine(), 'e2e4')
    expect(played.played?.sanMoves[0]).toBe('e4')
    expect(played.selected).toBe(-1)
    expect(fenAtExplorePly(played)).not.toBe(played.fen)
    expect(activeExploreLine(played)?.sanMoves[0]).toBe('e4')
    expect(selectExploreLine(played, -1).selected).toBe(-1)
    expect(jumpExplore(played, -1, 1).ply).toBe(1)
    const mating = new ChessGame()
    for (const uci of ['f2f3', 'e7e5', 'g2g4']) mating.applyUci(uci)
    const finished = await loadExplore(mating.fen(), createFakeEngine(), 'd8h4')
    expect(finished.played?.sanMoves).toEqual(['Qh4#'])
    const bare = {
      ...createFakeEngine(),
      async analyze() {
        return { bestMove: 'e7e5', lines: [] }
      },
    }
    const fallback = await loadExplore(game.cloneAtPly(0).fen(), bare, 'e2e4')
    expect(fallback.played?.uciMoves).toEqual(['e2e4', 'e7e5'])
    const silent = {
      ...createFakeEngine(),
      async analyze() {
        return { bestMove: '', lines: [] }
      },
    }
    const onlyPlayed = await loadExplore(game.cloneAtPly(0).fen(), silent, 'e2e4')
    expect(onlyPlayed.played?.uciMoves).toEqual(['e2e4'])
    const promoted = await loadExplore('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', createFakeEngine(), 'a7a8q')
    expect(promoted.played?.sanMoves[0]).toBe('a8=Q+')
    expect(fenAtExplorePly(explore)).toBe(explore.fen)
    const stepped = stepExplore(explore, 1)
    expect(fenAtExplorePly(stepped)).not.toBe(explore.fen)
    expect(stepExplore(stepped, -5).ply).toBe(0)
    expect(jumpExplore(explore, 0, 1)).toEqual(stepped)
    expect(jumpExplore({ ...stepped, selected: 0 }, 1, 0)).toMatchObject({ selected: 1, ply: 0 })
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
