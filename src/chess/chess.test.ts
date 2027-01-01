import { describe, expect, it } from 'vitest'
import { ChessGame, loadFen, sideToMoveFromFen } from './game.ts'
import { narrateCheck, narrateGameOver, narrateMove, spokenSquare, statusSpeech, turnSpeech } from './narrate.ts'
import { chessFromSide, opposite, resolveSide, sideFromChess } from './types.ts'

describe('types', () => {
  it('resolves sides', () => {
    expect(opposite('white')).toBe('black')
    expect(opposite('black')).toBe('white')
    expect(sideFromChess('w')).toBe('white')
    expect(sideFromChess('b')).toBe('black')
    expect(chessFromSide('white')).toBe('w')
    expect(chessFromSide('black')).toBe('b')
    expect(resolveSide('white')).toBe('white')
    expect(resolveSide('random', () => 0.1)).toBe('white')
    expect(resolveSide('random', () => 0.9)).toBe('black')
  })
})

describe('ChessGame', () => {
  it('plays uci and tracks history', () => {
    const game = new ChessGame()
    const played = game.applyUci('e2e4')
    expect(played.san).toBe('e4')
    expect(game.turn()).toBe('black')
    expect(game.movesSan()).toEqual(['e4'])
    expect(game.board()).toHaveLength(8)
    expect(game.pieceAt('e4')?.type).toBe('p')
    expect(game.cloneAtPly(1).fen()).toBe(game.fen())
    expect(game.legalMoves().length).toBeGreaterThan(0)
    expect(game.findMove('e7', 'e5')?.san).toBe('e5')
    expect(game.inCheck()).toBe(false)
    expect(game.isGameOver()).toBe(false)
    expect(game.isDraw()).toBe(false)
    expect(game.isStalemate()).toBe(false)
    expect(game.isCheckmate()).toBe(false)
    expect(game.undo()?.san).toBe('e4')
    expect(game.movesSan()).toEqual([])
    expect(game.undo()).toBeUndefined()
  })

  it('loads fen helpers', () => {
    const fen = '4k3/8/8/8/8/8/8/4K3 b - - 0 1'
    expect(loadFen(fen).turn()).toBe('black')
    expect(sideToMoveFromFen(fen)).toBe('black')
    expect(sideToMoveFromFen('start')).toBe('white')
    expect(new ChessGame(fen).turn()).toBe('black')
  })

  it('defaults promotion to queen when unspecified', () => {
    const game = new ChessGame('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
    expect(game.findMove('a7', 'a8')?.promotion).toBe('q')
    expect(game.findMove('a7', 'a8', 'knight')?.promotion).toBe('n')
  })
})

describe('narrate', () => {
  it('speaks moves and results', () => {
    const game = new ChessGame()
    const e4 = game.applyUci('e2e4')
    expect(spokenSquare('e4')).toBe('echo 4')
    expect(spokenSquare('a1')).toBe('alpha 1')
    expect(spokenSquare('h8')).toBe('hotel 8')
    expect(spokenSquare('z9')).toBe('z9')
    expect(spokenSquare('')).toBe('')
    expect(narrateMove(e4.move)).toBe('White moves pawn echo 2 to echo 4')
    game.applyUci('e7e5')
    game.applyUci('g1f3')
    game.applyUci('b8c6')
    game.applyUci('f1c4')
    game.applyUci('g8f6')
    const castleGame = new ChessGame()
    for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']) castleGame.applyUci(uci)
    const castle = castleGame.applyUci('e1g1')
    expect(narrateMove(castle.move)).toContain('castles kingside')

    const qs = new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    expect(narrateMove(qs.applyUci('e1c1').move)).toContain('queenside')

    const cap = new ChessGame()
    cap.applyUci('e2e4')
    cap.applyUci('d7d5')
    expect(narrateMove(cap.applyUci('e4d5').move)).toContain('takes')

    const promo = new ChessGame('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
    expect(narrateMove(promo.applyUci('a7a8q').move)).toContain('queen')

    expect(narrateCheck(true, false)).toBe('Check')
    expect(narrateCheck(false, true)).toBe('Checkmate')
    expect(narrateCheck(false, false)).toBe('')
    expect(narrateGameOver({ human: 'white', winner: 'white', reason: 'checkmate' })).toMatch(/You win/)
    expect(narrateGameOver({ human: 'white', winner: 'black', reason: 'checkmate' })).toMatch(/I win/)
    expect(narrateGameOver({ human: 'white', winner: null, reason: 'stalemate' })).toMatch(/Stalemate/)
    expect(narrateGameOver({ human: 'white', winner: null, reason: 'draw' })).toMatch(/draw/)
    expect(narrateGameOver({ human: 'white', winner: 'black', reason: 'forfeit' })).toMatch(/forfeited/)
    expect(statusSpeech({ inCheck: false, checkmate: false, turn: 'white' })).toMatch(/No check/)
    expect(statusSpeech({ inCheck: true, checkmate: false, turn: 'black' })).toMatch(/Black is in check/)
    expect(statusSpeech({ inCheck: true, checkmate: false, turn: 'white' })).toMatch(/White is in check/)
    expect(statusSpeech({ inCheck: true, checkmate: true, turn: 'white' })).toMatch(/Black wins/)
    expect(statusSpeech({ inCheck: true, checkmate: true, turn: 'black' })).toMatch(/White wins/)
    expect(turnSpeech({ turn: 'white', human: 'white', gameOver: false })).toMatch(/your move/)
    expect(turnSpeech({ turn: 'black', human: 'white', gameOver: false })).toMatch(/my move/)
    expect(turnSpeech({ turn: 'white', human: 'white', gameOver: true })).toMatch(/game is over/)
  })
})
