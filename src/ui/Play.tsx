import { useEffect, useMemo, useRef, useState } from 'react'
import { keepScreenAwake } from '../game/keepAwake.ts'
import { GameSession, type SessionSnapshot } from '../game/session.ts'
import type { ChessEngine } from '../engine/types.ts'
import type { Side } from '../chess/types.ts'
import { createListener, type Listener } from '../voice/listen.ts'
import { speechPhrases } from '../voice/phrases.ts'
import type { Speaker } from '../voice/speak.ts'
import { BoardModal } from './BoardModal.tsx'
import { CommandsModal } from './CommandsModal.tsx'
import { VoiceMeter } from './VoiceMeter.tsx'

type Props = {
  engine: ChessEngine
  speaker: Speaker
  human: Side
  rating: number
  autoPlay?: boolean
  /** UCI moves already played, when resuming a saved game. */
  moves?: string[]
  /** Called after every move and when the game ends, so it can be saved. */
  onProgress?: (session: GameSession) => void
  onEnded: (session: GameSession) => void
  onNewGame: () => void
  onQuit: () => void
}

export function Play({ engine, speaker, human, rating, autoPlay = false, moves, onProgress, onEnded, onNewGame, onQuit }: Props) {
  const session = useMemo(
    () => new GameSession({ engine, speaker, human, rating, autoPlay, moves }),
    [engine, speaker, human, rating, autoPlay, moves],
  )
  const [snap, setSnap] = useState<SessionSnapshot>(session.snapshot())
  const [tail, setTail] = useState('')
  const [boardOpen, setBoardOpen] = useState(false)
  const [commandsOpen, setCommandsOpen] = useState(false)
  const listenerRef = useRef<Listener | null>(null)

  useEffect(() => session.subscribe(setSnap), [session])

  useEffect(() => keepScreenAwake(), [])

  useEffect(() => {
    const listener = createListener({
      onTranscript: (_full, nextTail, isFinal, latestFinal) => {
        setTail(nextTail)
        if (isFinal && latestFinal) {
          void session.handleUtterance(latestFinal)
        }
      },
    })
    listenerRef.current = listener
    let cancelled = false
    void session.start().then(() => {
      if (!cancelled && !autoPlay) listener.start()
    })
    return () => {
      cancelled = true
      listener.stop()
      speaker.cancel()
    }
  }, [session, speaker, autoPlay])

  const ended = snap.phase === 'ended'
  useEffect(() => {
    onProgress?.(session)
  }, [snap.moves.length, ended, onProgress, session])

  useEffect(() => {
    const listener = listenerRef.current
    if (!listener) return
    if (snap.phase === 'speaking' || snap.phase === 'thinking' || snap.phase === 'paused') listener.pause()
    if (snap.phase === 'listening') {
      listener.setPhrases(speechPhrases(session.game))
      listener.resume()
    }
    if (snap.phase === 'ended') {
      listener.stop()
      onEnded(session)
    }
  }, [snap.phase, onEnded, session])

  const paused = snap.phase === 'paused'
  const meterMode =
    snap.phase === 'listening' || snap.phase === 'speaking' || snap.phase === 'thinking' || snap.phase === 'paused'
      ? snap.phase
      : 'idle'

  return (
    <main className="play">
      <VoiceMeter mode={meterMode} />
      <p className="status" data-testid="listen-status">
        {paused
          ? 'Paused'
          : autoPlay
            ? snap.phase === 'thinking'
              ? 'Thinking'
              : 'Auto play'
            : snap.phase === 'listening'
              ? 'Listening'
              : snap.phase === 'thinking'
                ? 'Thinking'
                : 'Speaking'}
      </p>
      {tail ? (
        <p className="tail" data-testid="transcript-tail">
          {tail}
        </p>
      ) : null}
      <p className="spoken">{snap.lastSpeech}</p>
      <div className="footer play-actions">
        <button
          type="button"
          onClick={() => {
            if (paused) session.resume()
            else session.pause()
          }}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button type="button" onClick={() => setBoardOpen(true)}>
          View Board
        </button>
        {paused && (
          <>
            <button type="button" onClick={() => setCommandsOpen(true)}>
              Commands
            </button>
            <button type="button" onClick={onQuit}>
              Quit to Main Menu
            </button>
          </>
        )}
      </div>
      {snap.phase === 'ended' && snap.resultText !== 'new-game' && (
        <section className="result">
          <p>{snap.resultText}</p>
        </section>
      )}
      {boardOpen && (
        <BoardModal fen={snap.fen} orientation={human} onClose={() => setBoardOpen(false)} />
      )}
      {commandsOpen && <CommandsModal onClose={() => setCommandsOpen(false)} />}
      {snap.resultText === 'new-game' && (
        <NewGameBridge onNewGame={onNewGame} />
      )}
    </main>
  )
}

function NewGameBridge({ onNewGame }: { onNewGame: () => void }) {
  useEffect(() => {
    onNewGame()
  }, [onNewGame])
  return null
}
