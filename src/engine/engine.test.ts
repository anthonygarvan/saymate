import { describe, expect, it, vi } from 'vitest'
import { createFakeEngine } from './fakeEngine.ts'
import { createStockfishClient, defaultEngineUrl, type WorkerLike } from './stockfishClient.ts'
import {
  clampRating,
  fullStrengthOptions,
  pickWeakMove,
  ratingOptions,
  weakSearchDepth,
  weaknessTemperature,
  blunderChance,
  randomLegalMove,
  weakMultiPv,
} from './strength.ts'
import { parseBestMove, parseInfoLine, parseScore, scoreToCp } from './uci.ts'
import { profileFromKnot } from './ratingCurve.ts'

describe('uci', () => {
  it('parses engine lines', () => {
    expect(parseInfoLine('info depth 10')).toBeNull()
    expect(parseInfoLine('info depth 10 score cp 12')).toBeNull()
    expect(parseInfoLine('info depth 12 multipv 2 score cp -30 pv e7e5 g1f3')?.pv).toEqual(['e7e5', 'g1f3'])
    expect(parseInfoLine('info depth 8 score mate 2 pv e2e4')?.multipv).toBe(1)
    expect(parseInfoLine('info score cp 12 pv e2e4')).toBeNull()
    expect(parseInfoLine('info depth 4 pv    ')).toBeNull()
    expect(parseScore('score mate -3').mate).toBe(-3)
    expect(parseScore('nothing').cp).toBe(0)
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4')
    expect(parseBestMove('bestmove (none)')).toBe('')
    expect(parseBestMove('info')).toBeNull()
    expect(scoreToCp({ mate: 3 })).toBeGreaterThan(9000)
    expect(scoreToCp({ mate: -2 })).toBeLessThan(-9000)
    expect(scoreToCp({ mate: 0 })).toBe(0)
    expect(scoreToCp({ cp: 15 })).toBe(15)
    expect(scoreToCp({})).toBe(0)
  })
})

describe('strength', () => {
  it('maps ratings', () => {
    expect(clampRating(480)).toBe(500)
    expect(clampRating(2010)).toBe(2000)
    expect(clampRating(1224)).toBe(1200)
    expect(ratingOptions(1500).some((line) => line.includes('UCI_Elo value 1500'))).toBe(true)
    expect(ratingOptions(800).some((line) => line.includes('Skill Level'))).toBe(true)
    expect(weakSearchDepth(500)).toBe(profileFromKnot(500).depth)
    expect(weakSearchDepth(1300)).toBeLessThan(weakSearchDepth(1350))
    expect(weakSearchDepth(2000)).toBe(12)
    expect(weaknessTemperature(1500)).toBe(0)
    expect(weaknessTemperature(500)).toBeGreaterThan(weaknessTemperature(1200))
    expect(weaknessTemperature(1200)).toBeGreaterThan(0)
    expect(fullStrengthOptions().length).toBeGreaterThan(0)
    expect(weakMultiPv(1000)).toBe(5)
    expect(weakMultiPv(1500)).toBe(1)
    expect(blunderChance(1500)).toBe(0)
    expect(blunderChance(500)).toBeGreaterThan(blunderChance(1200))
    expect(randomLegalMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', () => 0)).toMatch(/^[a-h][1-8]/)
    expect(randomLegalMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', () => 0.999)).toMatch(/^[a-h][1-8]/)
    expect(randomLegalMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toBe('')
    const lines = [
      { multipv: 1, score: { cp: 40 }, pv: ['e2e4'] },
      { multipv: 2, score: { cp: -200 }, pv: ['a2a3'] },
    ]
    expect(pickWeakMove(lines, 1800)).toBe('e2e4')
    expect(pickWeakMove([lines[0]!], 500)).toBe('e2e4')
    expect(pickWeakMove(lines, 500, () => 0.99)).toBe('a2a3')
    expect(pickWeakMove(lines, 500, () => 0)).toBe('e2e4')
    expect(pickWeakMove(lines, 500, () => 1)).toBe('a2a3')
    expect(pickWeakMove(lines, 500, () => 1.01)).toBe('a2a3')
    expect(() => pickWeakMove([], 500)).toThrow()
  })
})

function createMockWorker(): WorkerLike & { commands: string[] } {
  const commands: string[] = []
  const worker: WorkerLike & { commands: string[] } = {
    commands,
    onmessage: null,
    terminate: vi.fn(),
    postMessage(message: string) {
      commands.push(message)
      queueMicrotask(() => {
        const emit = (line: string) => worker.onmessage?.({ data: line } as MessageEvent<string>)
        if (message === 'uci') emit('uciok')
        if (message === 'isready') emit('readyok')
        if (message.startsWith('go')) {
          emit('info depth 8 multipv 1 score cp 20 pv e2e4 e7e5')
          emit('info depth 8 multipv 2 score cp -40 pv d2d4 d7d5')
          emit('bestmove e2e4 ponder e7e5')
        }
      })
    },
  }
  return worker
}

describe('stockfish client', () => {
  it('talks UCI through a worker', async () => {
    const worker = createMockWorker()
    const engine = createStockfishClient({ workerFactory: () => worker })
    await engine.init()
    await engine.init()
    await engine.setPlayStrength(1600)
    await engine.setFullStrength()
    expect(await engine.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1600)).toBe('e2e4')
    const weak = await engine.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 700)
    expect(weak).toMatch(/^[a-h][1-8]/)
    const focused = await engine.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 700, 'e7e5')
    expect(focused).toMatch(/^[a-h][1-8]/)
    const analysis = await engine.analyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { multipv: 2, movetime: 50 })
    expect(analysis.lines.length).toBeGreaterThan(0)
    const depth = await engine.analyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    expect(depth.bestMove).toBe('e2e4')
    engine.stop()
    engine.dispose()
    expect(defaultEngineUrl()).toContain('stockfish-19-lite-single.js')

    const exploding = createStockfishClient({
      workerFactory: () => ({
        onmessage: null,
        terminate() {},
        postMessage() {
          throw new Error('boom')
        },
      }),
    })
    await expect(exploding.init()).rejects.toThrow('boom')
    await expect(exploding.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1500)).rejects.toThrow()
  })

  it('falls back when analysis has no info lines', async () => {
    const worker: WorkerLike = {
      onmessage: null,
      terminate() {},
      postMessage(message: string) {
        queueMicrotask(() => {
          if (message === 'uci') worker.onmessage?.({ data: 'uciok' } as MessageEvent<string>)
          if (message === 'isready') worker.onmessage?.({ data: 'readyok' } as MessageEvent<string>)
          if (message.startsWith('go')) worker.onmessage?.({ data: 'bestmove d2d4' } as MessageEvent<string>)
        })
      },
    }
    const engine = createStockfishClient({ workerFactory: () => worker, engineUrl: '/custom.js' })
    const move = await engine.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 600)
    expect(move).toMatch(/^[a-h][1-8][a-h][1-8]/)
    engine.stop()
    engine.dispose()
  })

  it('finishes when the engine reports no legal move', async () => {
    const worker: WorkerLike = {
      onmessage: null,
      terminate() {},
      postMessage(message: string) {
        if (message === 'uci') worker.onmessage?.({ data: 'id name mock\r\n\r\nuciok\r\n' } as MessageEvent<string>)
        if (message === 'isready') worker.onmessage?.({ data: 'readyok' } as MessageEvent<string>)
        if (message.startsWith('go')) {
          worker.onmessage?.({ data: 'info depth 1 score mate 0\n\nbestmove (none)\n' } as MessageEvent<string>)
        }
      },
    }
    const engine = createStockfishClient({ workerFactory: () => worker })
    const analysis = await engine.analyze('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
    expect(analysis.bestMove).toBe('')
    engine.dispose()
  })

  it('constructs a real Worker when no factory is given', async () => {
    const worker = createMockWorker()
    vi.stubGlobal(
      'Worker',
      class {
        onmessage: WorkerLike['onmessage'] = null
        constructor() {
          worker.onmessage = (event) => this.onmessage?.(event)
        }
        postMessage(message: string) {
          worker.postMessage(message)
        }
        terminate() {
          worker.terminate()
        }
      },
    )
    const engine = createStockfishClient()
    await engine.init()
    engine.dispose()
    vi.unstubAllGlobals()
  })
})

describe('fake engine', () => {
  it('returns scripted and generated moves', async () => {
    const engine = createFakeEngine(['e2e4'])
    await engine.init()
    await engine.setPlayStrength(1000)
    await engine.setFullStrength()
    expect(await engine.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1000)).toBe('e2e4')
    expect(await engine.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1000)).toMatch(/^[a-h]/)
    const analysis = await engine.analyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { multipv: 3 })
    expect(analysis.lines).toHaveLength(3)
    expect((await engine.analyze('4k3/8/8/8/8/8/8/4K3 w - - 0 1')).bestMove).toBeTruthy()
    const mated = await engine.analyze('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
    expect(mated.bestMove).toBe('')
    expect(await engine.bestMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 1000)).toBe('')
    expect(await engine.bestMove('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 1000)).toMatch(/a7a8/)
    const illegalScript = createFakeEngine(['e7e5'])
    expect(await illegalScript.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1000)).toMatch(/^[a-h][1-8]/)
    engine.stop()
    engine.dispose()
  })
})
