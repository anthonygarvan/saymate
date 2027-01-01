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
export const MAX_SAVED_GAMES = 20
export const STARTING_ELO = 1000
/** High K so the 20-game window can swing from 1000 toward 1800. */
const ELO_K = 80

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

/** Score for the human: 1 win, 0.5 draw, 0 loss. Auto-play and unfinished games do not count. */
export function humanScore(game: SavedGame): number | null {
  if (!game.finished || game.autoPlay) return null
  const text = game.resultText
  if (text.includes('You win')) return 1
  if (text.includes('You forfeited') || text.includes('I win')) return 0
  if (/draw|stalemate/i.test(text)) return 0.5
  return null
}

/**
 * Elo from the saved games, oldest first, starting at 1000.
 * Only finished games against the bot are included.
 */
export function rollingElo(games: SavedGame[] = loadGames()): number {
  const played = games
    .filter((game) => humanScore(game) !== null)
    .sort((a, b) => a.updatedAt - b.updatedAt)
  let rating = STARTING_ELO
  for (const game of played) {
    const score = humanScore(game)!
    const expected = 1 / (1 + 10 ** ((game.rating - rating) / 400))
    rating += ELO_K * (score - expected)
  }
  return Math.round(rating)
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
