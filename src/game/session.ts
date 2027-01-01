import { ChessGame } from '../chess/game.ts'
import { narrateCheck, narrateGameOver, narrateMove, statusSpeech, turnSpeech } from '../chess/narrate.ts'
import { opposite, type Side } from '../chess/types.ts'
import type { ChessEngine } from '../engine/types.ts'
import { interpretMove, recoverHeardMove } from '../voice/interpret.ts'
import { parseCommand } from '../voice/parseCommand.ts'
import type { Speaker } from '../voice/speak.ts'

export type SessionPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'ended'

export type SessionSnapshot = {
  phase: SessionPhase
  fen: string
  turn: Side
  human: Side
  rating: number
  moves: string[]
  lastSpeech: string
  resultText: string
  inCheck: boolean
}

export type SessionListener = (snapshot: SessionSnapshot) => void

export class GameSession {
  game = new ChessGame()
  phase: SessionPhase = 'idle'
  lastSpeech = ''
  resultText = ''
  private listeners = new Set<SessionListener>()
  private engine: ChessEngine
  private speaker: Speaker
  readonly human: Side
  readonly rating: number
  readonly autoPlay: boolean
  private readonly maxPlies: number
  private botThinking = false

  constructor(options: {
    engine: ChessEngine
    speaker: Speaker
    human: Side
    rating: number
    fen?: string
    /** UCI moves already played, when resuming a saved game. */
    moves?: string[]
    autoPlay?: boolean
    maxPlies?: number
  }) {
    this.engine = options.engine
    this.speaker = options.speaker
    this.human = options.human
    this.rating = options.rating
    this.autoPlay = options.autoPlay === true
    this.maxPlies = options.maxPlies ?? 200
    if (options.fen) {
      this.game = new ChessGame(options.fen)
    }
    for (const uci of options.moves ?? []) this.game.applyUci(uci)
  }

  subscribe(listener: SessionListener): () => void {
    this.listeners.add(listener)
    listener(this.snapshot())
    return () => this.listeners.delete(listener)
  }

  snapshot(): SessionSnapshot {
    return {
      phase: this.phase,
      fen: this.game.fen(),
      turn: this.game.turn(),
      human: this.human,
      rating: this.rating,
      moves: this.game.movesSan(),
      lastSpeech: this.lastSpeech,
      resultText: this.resultText,
      inCheck: this.game.inCheck(),
    }
  }

  private emit() {
    const snap = this.snapshot()
    for (const listener of this.listeners) listener(snap)
  }

  private async say(text: string) {
    const stayEnded = this.phase === 'ended'
    this.lastSpeech = text
    if (this.phase === 'paused') {
      this.emit()
      return
    }
    if (this.autoPlay) {
      if (stayEnded || this.game.isGameOver()) {
        this.phase = 'ended'
      } else {
        this.phase = 'thinking'
      }
      this.emit()
      return
    }
    this.phase = 'speaking'
    this.emit()
    await this.speaker.speak(text)
    if (this.snapshot().phase === 'paused') {
      this.emit()
      return
    }
    if (stayEnded || this.game.isGameOver()) {
      this.phase = 'ended'
    } else {
      this.phase = 'listening'
    }
    this.emit()
  }

  async start() {
    await this.engine.init()
    await this.engine.setPlayStrength(this.rating)
    if (this.autoPlay) {
      await this.say(`Auto game. Both sides play at rating ${this.rating}.`)
      if (this.snapshot().phase === 'paused') return
      if (await this.finishIfOver()) return
      await this.playAutoLoop()
      return
    }
    const side = this.human === 'white' ? 'White' : 'Black'
    const last = this.game.history.at(-1)
    await this.say(
      last
        ? `Game resumed. You are ${side}. Rating ${this.rating}. Last move: ${narrateMove(last.move)}.`
        : `Game start. You are ${side}. Rating ${this.rating}.`,
    )
    if (this.phase === 'paused' || this.phase === 'ended') return
    await this.continuePlay()
  }

  /** Hand the turn to whoever should act next. */
  private async continuePlay() {
    if (this.game.isGameOver()) {
      await this.finishIfOver()
      return
    }
    if (this.botThinking) {
      // A search from before the pause is still running and will play its move.
      this.phase = 'thinking'
      this.emit()
      return
    }
    if (this.autoPlay) {
      this.phase = 'thinking'
      this.emit()
      await this.playAutoLoop()
      return
    }
    if (this.game.turn() !== this.human) {
      await this.playBotMove()
      return
    }
    this.phase = 'listening'
    this.emit()
  }

  pause() {
    if (this.phase === 'ended') return
    this.phase = 'paused'
    this.speaker.cancel()
    this.emit()
  }

  resume() {
    if (this.phase !== 'paused') return
    void this.continuePlay()
  }

  async handleUtterance(raw: string) {
    if (this.autoPlay) return
    if (this.phase === 'paused') {
      const parsed = parseCommand(raw)
      if (parsed.ok && parsed.command.type === 'resume') {
        this.phase = 'listening'
        await this.say('Game resumed.')
        if (this.snapshot().phase === 'paused') return
        await this.continuePlay()
      }
      return
    }
    if (this.phase !== 'listening') return

    const parsed = parseCommand(raw)
    if (!parsed.ok) {
      if (this.game.turn() !== this.human) {
        if (recoverHeardMove(this.game, raw)) await this.say('Wait for my move.')
        return
      }
      await this.playHeardMove(recoverHeardMove(this.game, raw))
      return
    }

    const command = parsed.command
    if (command.type === 'repeat') {
      await this.say(this.lastSpeech || 'There is nothing to repeat yet.')
      return
    }
    if (command.type === 'pause') {
      this.pause()
      await this.speaker.speak('Game paused.')
      this.lastSpeech = 'Game paused.'
      this.emit()
      return
    }
    if (command.type === 'resume') {
      await this.say('Already listening.')
      return
    }
    if (command.type === 'new-game') {
      this.phase = 'ended'
      this.resultText = 'new-game'
      this.emit()
      return
    }
    if (command.type === 'forfeit') {
      this.resultText = narrateGameOver({ human: this.human, winner: opposite(this.human), reason: 'forfeit' })
      this.phase = 'ended'
      await this.say(this.resultText)
      return
    }
    if (command.type === 'undo') {
      await this.undoLastMove()
      return
    }
    if (command.type === 'whose-turn') {
      await this.say(
        turnSpeech({
          turn: this.game.turn(),
          human: this.human,
          gameOver: this.game.isGameOver(),
        }),
      )
      return
    }
    if (command.type === 'check' || command.type === 'checkmate') {
      await this.say(
        statusSpeech({
          inCheck: this.game.inCheck(),
          checkmate: this.game.isCheckmate(),
          turn: this.game.turn(),
        }),
      )
      return
    }

    if (this.game.turn() !== this.human) {
      await this.say('Wait for my move.')
      return
    }

    await this.playHeardMove(interpretMove(this.game, command))
  }

  private async undoLastMove() {
    let humanIndex = -1
    for (let index = this.game.history.length - 1; index >= 0; index -= 1) {
      if (this.game.history[index]!.side === this.human) {
        humanIndex = index
        break
      }
    }
    if (humanIndex < 0) {
      await this.say('There is no move to undo.')
      return
    }
    let undone = this.game.undo()!
    while (this.game.history.length > humanIndex) {
      undone = this.game.undo()!
    }
    await this.say(`Undid ${narrateMove(undone.move)}. Your move.`)
  }

  private async playHeardMove(resolved: ReturnType<typeof interpretMove> | null) {
    if (!resolved) return
    if (!resolved.ok) {
      await this.say(resolved.reason)
      return
    }

    const played = this.game.apply({
      from: resolved.move.from,
      to: resolved.move.to,
      promotion: resolved.move.promotion,
    })
    const checkBit = narrateCheck(this.game.inCheck(), this.game.isCheckmate())
    await this.say(`${narrateMove(played.move)}${checkBit ? `. ${checkBit}` : ''}`)
    if (await this.finishIfOver()) return
    if (this.snapshot().phase === 'paused') return
    await this.playBotMove()
  }

  private async finishIfOver(): Promise<boolean> {
    if (!this.game.isGameOver()) return false
    let winner: Side | null = null
    let reason: 'checkmate' | 'stalemate' | 'draw' = 'draw'
    if (this.game.isCheckmate()) {
      winner = opposite(this.game.turn())
      reason = 'checkmate'
    } else if (this.game.isStalemate()) {
      reason = 'stalemate'
    }
    this.resultText = this.autoPlay
      ? autoGameOverText(winner, reason)
      : narrateGameOver({ human: this.human, winner, reason })
    this.phase = 'ended'
    await this.say(this.resultText)
    this.phase = 'ended'
    this.emit()
    return true
  }

  private async playAutoLoop() {
    while (!this.game.isGameOver() && this.phase !== 'paused' && this.phase !== 'ended') {
      if (this.game.history.length >= this.maxPlies) {
        this.resultText = 'The test game reached the move limit. Good game.'
        this.phase = 'ended'
        await this.say(this.resultText)
        this.phase = 'ended'
        this.emit()
        return
      }
      await this.playBotMove()
    }
  }

  private async playBotMove() {
    this.phase = 'thinking'
    this.emit()
    this.botThinking = true
    const lastMove = this.game.history.at(-1)?.uci ?? ''
    const uci = await this.engine.bestMove(this.game.fen(), this.rating, lastMove).finally(() => {
      this.botThinking = false
    })
    if (!uci) {
      if (this.autoPlay) {
        this.resultText = 'I could not find a move.'
        this.phase = 'ended'
      }
      await this.say('I could not find a move.')
      return
    }
    const played = this.game.applyUci(uci)
    const checkBit = narrateCheck(this.game.inCheck(), this.game.isCheckmate())
    await this.say(`${narrateMove(played.move)}${checkBit ? `. ${checkBit}` : ''}`)
    if (this.snapshot().phase === 'paused') return
    await this.finishIfOver()
  }
}

function autoGameOverText(winner: Side | null, reason: 'checkmate' | 'stalemate' | 'draw'): string {
  if (reason === 'stalemate') return 'Stalemate. The test game is a draw.'
  if (reason === 'draw') return 'The test game is a draw.'
  const side = winner === 'black' ? 'Black' : 'White'
  return `${side} wins by checkmate.`
}
