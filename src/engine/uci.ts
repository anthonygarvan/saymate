import type { EngineLine, EngineScore } from './types.ts'

export function parseInfoLine(line: string): EngineLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null
  const multipvMatch = line.match(/\bmultipv (\d+)/)
  const depthMatch = line.match(/\bdepth (\d+)/)
  if (!depthMatch) return null
  const score = parseScore(line)
  const pv = line.split(' pv ')[1]!.trim().split(/\s+/).filter(Boolean)
  if (pv.length === 0) return null
  return {
    multipv: multipvMatch ? Number(multipvMatch[1]) : 1,
    score,
    pv,
  }
}

export function parseScore(line: string): EngineScore {
  const mate = line.match(/\bscore mate (-?\d+)/)
  if (mate) return { mate: Number(mate[1]) }
  const cp = line.match(/\bscore cp (-?\d+)/)
  if (cp) return { cp: Number(cp[1]) }
  return { cp: 0 }
}

export function parseBestMove(line: string): string | null {
  const none = line.match(/^bestmove \(none\)/)
  if (none) return ''
  const match = line.match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)/)
  return match ? match[1]! : null
}

export function scoreToCp(score: EngineScore): number {
  if (score.mate !== undefined) {
    if (score.mate === 0) return 0
    return score.mate > 0 ? 10000 - score.mate : -10000 - score.mate
  }
  return score.cp ?? 0
}
