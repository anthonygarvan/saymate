import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HISTORY_KEY, humanScore, loadGames, MAX_SAVED_GAMES, rollingElo, saveGame, STARTING_ELO, type SavedGame } from './history.ts'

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

  it('keeps the twenty most recent games, newest first', () => {
    expect(loadGames()).toEqual([])
    for (let id = 1; id <= 22; id++) saveGame(saved(id))
    const games = loadGames()
    expect(games).toHaveLength(MAX_SAVED_GAMES)
    expect(games[0]?.id).toBe('22')
    expect(games.at(-1)?.id).toBe('3')
  })

  it('starts at 1000 and rolls Elo through finished games against the bot', () => {
    expect(rollingElo([])).toBe(STARTING_ELO)
    expect(humanScore(saved(1))).toBeNull()
    expect(humanScore(saved(1, { finished: true, autoPlay: true, resultText: 'Checkmate. You win.' }))).toBeNull()
    expect(humanScore(saved(1, { finished: true, resultText: 'Checkmate. You win. That was a strong game. Well played.' }))).toBe(1)
    expect(humanScore(saved(1, { finished: true, resultText: 'Checkmate. I win this one. Good game.' }))).toBe(0)
    expect(humanScore(saved(1, { finished: true, resultText: 'You forfeited. Good game.' }))).toBe(0)
    expect(humanScore(saved(1, { finished: true, resultText: 'The game is a draw. Well played. Good game.' }))).toBe(0.5)
    expect(humanScore(saved(1, { finished: true, resultText: 'Stalemate. A hard-fought draw. Good game.' }))).toBe(0.5)
    expect(humanScore(saved(1, { finished: true, resultText: 'The test game reached the move limit. Good game.' }))).toBeNull()

    const win = saved(2, {
      finished: true,
      rating: 1000,
      updatedAt: 2,
      resultText: 'Checkmate. You win. That was a strong game. Well played.',
    })
    const loss = saved(1, {
      finished: true,
      rating: 1000,
      updatedAt: 1,
      resultText: 'Checkmate. I win this one. Good game.',
    })
    expect(rollingElo([win])).toBe(1040)
    expect(rollingElo([loss, win])).toBe(1005)

    const upset = saved(3, {
      finished: true,
      rating: 1200,
      updatedAt: 3,
      resultText: 'Checkmate. You win. That was a strong game. Well played.',
    })
    expect(rollingElo([upset])).toBe(1061)

    const twentyWinsVs1800 = Array.from({ length: 20 }, (_, index) =>
      saved(index + 1, {
        finished: true,
        rating: 1800,
        updatedAt: index + 1,
        resultText: 'Checkmate. You win. That was a strong game. Well played.',
      }),
    )
    expect(rollingElo(twentyWinsVs1800)).toBeGreaterThanOrEqual(1800)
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
