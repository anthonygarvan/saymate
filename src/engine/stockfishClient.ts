import { chooseHumanMove } from './humanWeakness.ts'
import {
  fullStrengthOptions,
  NATIVE_ELO_FLOOR,
  ratingOptions,
  weakMultiPv,
  weakSearchDepth,
} from './strength.ts'
import type { AnalysisResult, AnalyzeOptions, ChessEngine, EngineLine } from './types.ts'
import { parseBestMove, parseInfoLine } from './uci.ts'

export type WorkerLike = {
  postMessage(message: string): void
  terminate(): void
  onmessage: ((event: MessageEvent<string>) => void) | null
}

export type StockfishClientOptions = {
  workerFactory?: () => WorkerLike
  engineUrl?: string
}

export function defaultEngineUrl(): string {
  return `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`
}

export function createStockfishClient(options: StockfishClientOptions = {}): ChessEngine {
  const engineUrl = options.engineUrl ?? defaultEngineUrl()
  let worker: WorkerLike | null = null
  let ready: Promise<void> | null = null
  let queue: Promise<unknown> = Promise.resolve()

  const ensureWorker = () => {
    if (worker) return worker
    worker = options.workerFactory
      ? options.workerFactory()
      : (new Worker(engineUrl) as unknown as WorkerLike)
    return worker
  }

  const send = (command: string) => {
    ensureWorker().postMessage(command)
  }

  const listen = (predicate: (line: string) => boolean, collect?: (line: string) => void) => {
    const active = ensureWorker()
    return new Promise<void>((resolve) => {
      active.onmessage = (event: MessageEvent<string>) => {
        for (const raw of String(event.data).split(/\r?\n/)) {
          const line = raw.trim()
          if (!line) continue
          collect?.(line)
          if (predicate(line)) {
            active.onmessage = null
            resolve()
            return
          }
        }
      }
    })
  }

  const init = () => {
    if (ready) return ready
    ready = (async () => {
      const uciReady = listen((line) => line === 'uciok')
      send('uci')
      await uciReady
      const engineReady = listen((line) => line === 'readyok')
      send('isready')
      await engineReady
    })()
    return ready
  }

  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task)
    queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  const search = async (fen: string, go: string, multipv: number): Promise<AnalysisResult> => {
    await init()
    send(`setoption name MultiPV value ${multipv}`)
    send(`position fen ${fen}`)
    const latest = new Map<number, EngineLine>()
    let bestMove = ''
    const finished = listen(
      (line) => {
        const parsed = parseBestMove(line)
        if (parsed === null) return false
        bestMove = parsed
        return true
      },
      (line) => {
        const info = parseInfoLine(line)
        if (info) latest.set(info.multipv, info)
      },
    )
    send(go)
    await finished
    const lines = [...latest.values()].sort((a, b) => a.multipv - b.multipv)
    return { bestMove, lines }
  }

  return {
    init,
    async setPlayStrength(rating: number) {
      await init()
      for (const command of ratingOptions(rating)) send(command)
    },
    async setFullStrength() {
      await init()
      for (const command of fullStrengthOptions()) send(command)
    },
    bestMove(fen: string, rating: number, lastMove = '') {
      return enqueue(async () => {
        await init()
        for (const command of ratingOptions(rating)) send(command)
        if (rating >= NATIVE_ELO_FLOOR) {
          const result = await search(fen, 'go movetime 400', 1)
          return result.bestMove
        }
        const depth = weakSearchDepth(rating)
        const result = await search(fen, `go depth ${depth}`, weakMultiPv(rating))
        return chooseHumanMove(
          fen,
          rating,
          result.lines.length ? result.lines : [{ multipv: 1, score: { cp: 0 }, pv: [result.bestMove] }],
          lastMove,
        )
      })
    },
    analyze(fen: string, analyzeOptions: AnalyzeOptions = {}) {
      return enqueue(async () => {
        await init()
        for (const command of fullStrengthOptions()) send(command)
        const multipv = analyzeOptions.multipv ?? 1
        const go = analyzeOptions.movetime
          ? `go movetime ${analyzeOptions.movetime}`
          : `go depth ${analyzeOptions.depth ?? 14}`
        return search(fen, go, multipv)
      })
    },
    stop() {
      worker?.postMessage('stop')
    },
    dispose() {
      worker?.postMessage('quit')
      worker?.terminate()
      worker = null
      ready = null
    },
  }
}
