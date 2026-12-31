import { Chess } from 'chess.js'
import type { AnalysisResult, AnalyzeOptions, ChessEngine } from './types.ts'

export function createFakeEngine(scripted: string[] = []): ChessEngine {
  const queue = [...scripted]
  return {
    async init() {},
    async setPlayStrength() {},
    async setFullStrength() {},
    async bestMove(fen: string) {
      const chess = new Chess(fen)
      const legal = chess.moves({ verbose: true })
      const next = queue.shift()
      if (next) {
        const match = legal.find((move) => `${move.from}${move.to}${move.promotion ?? ''}` === next)
        if (match) return next
      }
      const move = legal[0]
      if (!move) return ''
      return `${move.from}${move.to}${move.promotion ?? ''}`
    },
    async analyze(fen: string, options: AnalyzeOptions = {}): Promise<AnalysisResult> {
      const chess = new Chess(fen)
      const moves = chess.moves({ verbose: true })
      const multipv = options.multipv ?? 1
      const lines = moves.slice(0, multipv).map((move, index) => ({
        multipv: index + 1,
        score: { cp: 20 - index * 15 },
        pv: [`${move.from}${move.to}${move.promotion ?? ''}`],
      }))
      return { bestMove: lines[0]?.pv[0] ?? '', lines }
    },
    stop() {},
    dispose() {},
  }
}
