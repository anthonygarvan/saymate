import { useEffect, useMemo, useRef, useState } from 'react'
import { keepScreenAwake } from '../game/keepAwake.ts'
import { isE2eMode } from '../game/query.ts'
import { GameSession, type SessionSnapshot } from '../game/session.ts'
import type { ChessEngine } from '../engine/types.ts'
import type { Side } from '../chess/types.ts'
import { createListener, type Listener } from '../voice/listen.ts'
import { speechPhrases } from '../voice/phrases.ts'
import { isVoskReady, prepareVosk } from '../voice/voskListen.ts'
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

type SpeechPhase = 'loading' | 'ready' | 'error'

function skipSpeechLoad(autoPlay: boolean): boolean {
  if (autoPlay) return true
  if (typeof window === 'undefined') return true
  return isE2eMode(window.location.search) || isVoskReady()
}

function speechErrorText(code: string): string {
  if (code === 'vosk-download-failed') return 'Could not download the speech model.'
  if (code === 'vosk-mic-unavailable') return 'Microphone permission is required to play by voice.'
  return 'Could not load speech recognition. Check the connection and try again.'
}

export function Play({ engine, speaker, human, rating, autoPlay = false, moves, onProgress, onEnded, onNewGame, onQuit }: Props) {
  const session = useMemo(
    () => new GameSession({ engine, speaker, human, rating, autoPlay, moves }),
    [engine, speaker, human, rating, autoPlay, moves],
  )
  const [snap, setSnap] = useState<SessionSnapshot>(session.snapshot())
  const [tail, setTail] = useState('')
  const [listenNote, setListenNote] = useState('')
  const [boardOpen, setBoardOpen] = useState(false)
  const [commandsOpen, setCommandsOpen] = useState(false)
  const [speechPhase, setSpeechPhase] = useState<SpeechPhase>(skipSpeechLoad(autoPlay) ? 'ready' : 'loading')
  const [loadPercent, setLoadPercent] = useState<number | null>(null)
  const [speechError, setSpeechError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const listenerRef = useRef<Listener | null>(null)

  useEffect(() => session.subscribe(setSnap), [session])

  useEffect(() => keepScreenAwake(), [])

  useEffect(() => {
    if (speechPhase !== 'loading') return
    let cancelled = false
    void prepareVosk((progress) => {
      if (cancelled || !progress.total) return
      setLoadPercent(Math.min(100, Math.round((progress.loaded / progress.total) * 100)))
    })
      .then(() => {
        if (!cancelled) setSpeechPhase('ready')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const code = error instanceof Error ? error.message : 'vosk-load-failed'
        setSpeechError(speechErrorText(code))
        setSpeechPhase('error')
      })
    return () => {
      cancelled = true
    }
  }, [speechPhase, loadAttempt])

  useEffect(() => {
    if (speechPhase !== 'ready') return
    const listener = createListener({
      onTranscript: (_full, nextTail, isFinal, latestFinal) => {
        setTail(nextTail)
        if (isFinal && latestFinal) {
          void session.handleUtterance(latestFinal)
        }
      },
      onStatus: (message) => setListenNote(message),
      onError: (message) => setListenNote(speechErrorText(message)),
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
  }, [session, speaker, autoPlay, speechPhase])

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

  if (speechPhase !== 'ready') {
    return (
      <main className="speech-load">
        <h1>Saymate</h1>
        <p className="status" data-testid="speech-load-status">
          {speechPhase === 'error' ? 'Speech unavailable' : 'Loading speech'}
        </p>
        <p className="lede">
          {speechPhase === 'error'
            ? speechError
            : 'Preparing local speech recognition. The first visit downloads about 40 MB, then the model stays cached on this device.'}
        </p>
        {speechPhase === 'loading' ? (
          <>
            <div
              className={`load-bar${loadPercent === null ? ' indeterminate' : ''}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={loadPercent ?? undefined}
              data-testid="speech-load-progress"
            >
              <span style={loadPercent === null ? undefined : { width: `${loadPercent}%` }} />
            </div>
            {loadPercent !== null ? <p className="tail">{loadPercent}%</p> : null}
          </>
        ) : null}
        <div className="footer play-actions">
          {speechPhase === 'error' ? (
            <button
              type="button"
              className="cta"
              onClick={() => {
                setLoadPercent(null)
                setSpeechError('')
                setLoadAttempt((attempt) => attempt + 1)
                setSpeechPhase('loading')
              }}
            >
              Try again
            </button>
          ) : null}
          <button type="button" onClick={onQuit}>
            Back to Main Menu
          </button>
        </div>
      </main>
    )
  }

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
      {listenNote ? (
        <p className="tail" data-testid="listen-note">
          {listenNote}
        </p>
      ) : null}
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
