import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HISTORY_KEY, loadGames, MAX_SAVED_GAMES, saveGame, type SavedGame } from './history.ts'

function saved(id: number, extra: Partial<SavedGame> = {}): SavedGame {
  return {
    id: String(id),
    startedAt: id,
    updatedAt: id,
    human: 'white',
    rating: 1200,
    autoPlay: false,
    moves: ['e2e4'],
    finished: false,
    resultText: '',
    ...extra,
  }
}

describe('saved games', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('keeps the ten most recent games, newest first', () => {
    expect(loadGames()).toEqual([])
    for (let id = 1; id <= 12; id++) saveGame(saved(id))
    const games = loadGames()
    expect(games).toHaveLength(MAX_SAVED_GAMES)
    expect(games[0]?.id).toBe('12')
    expect(games.at(-1)?.id).toBe('3')
  })

  it('updates a game in place and moves it to the front', () => {
    saveGame(saved(1))
    saveGame(saved(2))
    saveGame(saved(1, { updatedAt: 3, moves: ['e2e4', 'e7e5'], human: 'black' }))
    const games = loadGames()
    expect(games.map((game) => game.id)).toEqual(['1', '2'])
    expect(games[0]?.moves).toEqual(['e2e4', 'e7e5'])
  })

  it('ignores damaged entries and unreadable storage', () => {
    const broken = [null, 'game', {}, { ...saved(1), moves: ['castle'] }, { ...saved(2), moves: 'e2e4' }, saved(3)]
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(broken))
    expect(loadGames().map((game) => game.id)).toEqual(['3'])
    window.localStorage.setItem(HISTORY_KEY, '{"not":"a list"}')
    expect(loadGames()).toEqual([])
    window.localStorage.setItem(HISTORY_KEY, 'not json')
    expect(loadGames()).toEqual([])
  })

  it('does not throw when storage is full', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() => saveGame(saved(1))).not.toThrow()
  })
})
