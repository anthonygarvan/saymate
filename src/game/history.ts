import type { Side } from '../chess/types.ts'

export type SavedGame = {
  id: string
  startedAt: number
  updatedAt: number
  human: Side
  rating: number
  autoPlay: boolean
  /** UCI moves from the standard starting position. */
  moves: string[]
  finished: boolean
  resultText: string
}

export const HISTORY_KEY = 'saymate.games.v1'
export const MAX_SAVED_GAMES = 10

function isSavedGame(value: unknown): value is SavedGame {
  if (typeof value !== 'object' || value === null) return false
  const game = value as Record<string, unknown>
  const typesOk = [
    typeof game.id === 'string',
    typeof game.startedAt === 'number',
    typeof game.updatedAt === 'number',
    game.human === 'white' || game.human === 'black',
    typeof game.rating === 'number',
    typeof game.autoPlay === 'boolean',
    typeof game.finished === 'boolean',
    typeof game.resultText === 'string',
    Array.isArray(game.moves) && game.moves.every((move) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(String(move))),
  ]
  return typesOk.every(Boolean)
}

/** Saved games, most recently played first. Unreadable storage counts as empty. */
export function loadGames(): SavedGame[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(HISTORY_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isSavedGame).sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    return []
  }
}

/** Insert or update a game, keeping only the most recent ones. Play continues even if storage is blocked or full. */
export function saveGame(game: SavedGame): void {
  const others = loadGames().filter((entry) => entry.id !== game.id)
  const next = [game, ...others].slice(0, MAX_SAVED_GAMES)
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  } catch {
    // Nothing useful to do mid-game: the game itself is unaffected.
  }
}
