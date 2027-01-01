export type EngineScore = {
  cp?: number
  mate?: number
}

export type EngineLine = {
  multipv: number
  score: EngineScore
  pv: string[]
}

export type AnalysisResult = {
  bestMove: string
  lines: EngineLine[]
}

export type AnalyzeOptions = {
  depth?: number
  movetime?: number
  multipv?: number
}

export type ChessEngine = {
  init(): Promise<void>
  setPlayStrength(rating: number): Promise<void>
  setFullStrength(): Promise<void>
  bestMove(fen: string, rating: number, lastMove?: string): Promise<string>
  analyze(fen: string, options?: AnalyzeOptions): Promise<AnalysisResult>
  stop(): void
  dispose(): void
}
