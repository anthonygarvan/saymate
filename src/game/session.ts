import { ChessGame } from '../chess/game.ts'
import { narrateCheck, narrateGameOver, narrateMove, statusSpeech, turnSpeech } from '../chess/narrate.ts'
import { opposite, type Side } from '../chess/types.ts'
import type { ChessEngine } from '../engine/types.ts'
import { parseCommand, resolveMove } from '../voice/parseCommand.ts'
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

  constructor(options: { engine: ChessEngine; speaker: Speaker; human: Side; rating: number; fen?: string }) {
    this.engine = options.engine
    this.speaker = options.speaker
    this.human = options.human
    this.rating = options.rating
    if (options.fen) {
      this.game = new ChessGame(options.fen)
    }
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
    this.phase = 'speaking'
    this.emit()
    await this.speaker.speak(text)
    if (stayEnded || this.game.isGameOver()) {
      this.phase = 'ended'
    } else if (this.phase === 'speaking') {
      this.phase = 'listening'
    }
    this.emit()
  }

  async start() {
    await this.engine.init()
    await this.engine.setPlayStrength(this.rating)
    const side = this.human === 'white' ? 'White' : 'Black'
    await this.say(`Game start. You are ${side}. Rating ${this.rating}.`)
    if (this.phase === 'paused' || this.phase === 'ended') return
    if (this.human === 'black') {
      await this.playBotMove()
    } else {
      this.phase = 'listening'
      this.emit()
    }
  }

  pause() {
    if (this.phase === 'ended') return
    this.phase = 'paused'
    this.speaker.cancel()
    this.emit()
  }

  resume() {
    if (this.phase !== 'paused') return
    this.phase = 'listening'
    this.emit()
  }

  async handleUtterance(raw: string) {
    if (this.phase === 'paused') {
      const parsed = parseCommand(raw)
      if (parsed.ok && parsed.command.type === 'resume') {
        this.resume()
        await this.say('Game resumed.')
      }
      return
    }
    if (this.phase !== 'listening') return

    const parsed = parseCommand(raw)
    if (!parsed.ok) return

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

    const resolved = resolveMove(this.game, command)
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
    this.resultText = narrateGameOver({ human: this.human, winner, reason })
    this.phase = 'ended'
    await this.say(this.resultText)
    this.phase = 'ended'
    this.emit()
    return true
  }

  private async playBotMove() {
    this.phase = 'thinking'
    this.emit()
    const uci = await this.engine.bestMove(this.game.fen(), this.rating)
    if (!uci) {
      await this.say('I could not find a move.')
      return
    }
    const played = this.game.applyUci(uci)
    const checkBit = narrateCheck(this.game.inCheck(), this.game.isCheckmate())
    await this.say(`${narrateMove(played.move)}${checkBit ? `. ${checkBit}` : ''}`)
    await this.finishIfOver()
  }
}
