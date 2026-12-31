import { useEffect, useRef } from 'react'
import { createMicMonitor, type MicMonitor } from '../voice/mic.ts'

type Mode = 'listening' | 'speaking' | 'thinking' | 'paused' | 'idle'

type Props = {
  mode: Mode
  monitor?: MicMonitor
}

export function VoiceMeter({ mode, monitor }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const monitorRef = useRef<MicMonitor>(monitor ?? createMicMonitor())

  useEffect(() => {
    const mic = monitorRef.current
    // Speech recognition owns the microphone while listening. A second capture aborts it.
    mic.stop()
    return () => mic.stop()
  }, [mode])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let frame = 0
    let raf = 0

    const draw = () => {
      const width = canvas.width
      const height = canvas.height
      ctx.clearRect(0, 0, width, height)
      const levels = syntheticLevels(frame, mode === 'listening' ? 'speaking' : mode)
      drawSquiggle(ctx, width, height, frame, mode, average(levels))
      frame += 1
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [mode])

  return (
    <canvas
      ref={canvasRef}
      className="voice-meter"
      data-testid="voice-meter"
      width={640}
      height={120}
      aria-hidden="true"
    />
  )
}

function syntheticLevels(frame: number, mode: Mode): number[] {
  const amp = mode === 'speaking' ? 0.7 : mode === 'thinking' ? 0.28 : 0.08
  return Array.from({ length: 24 }, (_, index) => {
    const wave = Math.sin(frame / 48 + index / 2.4)
    return Math.max(0.06, amp * (0.45 + 0.55 * Math.abs(wave)))
  })
}

function average(levels: number[]): number {
  if (levels.length === 0) return 0
  return levels.reduce((sum, value) => sum + value, 0) / levels.length
}

function drawSquiggle(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: number,
  mode: Mode,
  energy: number,
) {
  ctx.beginPath()
  const mid = height * 0.5
  const amp = mode === 'paused' || mode === 'idle' ? 4 : 10 + energy * 22
  for (let x = 0; x <= width; x += 6) {
    const y = mid + Math.sin(x / 28 + frame / 60) * amp
    if (x === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.strokeStyle = mode === 'paused' ? 'rgba(61, 204, 122, 0.28)' : '#3dcc7a'
  ctx.lineWidth = 2
  ctx.stroke()
}
