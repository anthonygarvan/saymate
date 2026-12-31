import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMicMonitor } from './mic.ts'

function fakeAnalyser(values: number[]) {
  return {
    fftSize: 64,
    frequencyBinCount: values.length,
    getByteFrequencyData(target: Uint8Array) {
      values.forEach((value, index) => {
        target[index] = value
      })
    },
  } as unknown as AnalyserNode
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createMicMonitor', () => {
  it('no-ops without media devices and when already active', async () => {
    const idle = createMicMonitor(undefined)
    await idle.start()
    expect(idle.active).toBe(false)
    expect(idle.levels(3)).toEqual([0, 0, 0])
    expect(idle.levels(0)).toEqual([])
    idle.stop()

    const missing = createMicMonitor({} as MediaDevices)
    await missing.start()
    expect(missing.active).toBe(false)
  })

  it('reads frequency levels from the microphone', async () => {
    const stop = vi.fn()
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream
    const analyser = fakeAnalyser([0, 255, 128, 64])
    const context = {
      createAnalyser: () => analyser,
      createMediaStreamSource: () => ({ connect: vi.fn() }),
      close: vi.fn(async () => undefined),
    }
    const mediaDevices = {
      getUserMedia: vi.fn(async () => stream),
    } as unknown as MediaDevices
    const mic = createMicMonitor(mediaDevices, () => context as never)
    await mic.start()
    await mic.start()
    expect(mic.active).toBe(true)
    const levels = mic.levels(2)
    expect(levels).toHaveLength(2)
    expect(levels[0]).toBeGreaterThan(0)
    expect(mic.levels(8).length).toBe(8)
    expect(mic.levels(0)).toEqual([])
    mic.stop()
    expect(stop).toHaveBeenCalled()
    expect(mic.active).toBe(false)
  })

  it('recovers from getUserMedia failure', async () => {
    const mediaDevices = {
      getUserMedia: vi.fn(async () => {
        throw new Error('denied')
      }),
    } as unknown as MediaDevices
    const mic = createMicMonitor(mediaDevices, () => {
      throw new Error('no context')
    })
    await mic.start()
    expect(mic.active).toBe(false)
  })

  it('stops tracks when the audio context fails after capture', async () => {
    const stop = vi.fn()
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream
    const mediaDevices = {
      getUserMedia: vi.fn(async () => stream),
    } as unknown as MediaDevices
    const mic = createMicMonitor(mediaDevices, () => {
      throw new Error('no context')
    })
    await mic.start()
    expect(stop).toHaveBeenCalled()
    expect(mic.active).toBe(false)
  })

  it('uses navigator media devices and the default audio context', async () => {
    const stop = vi.fn()
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream
    const analyser = fakeAnalyser([10, 20, 30, 40])
    class FakeAudioContext {
      createAnalyser() {
        return analyser
      }
      createMediaStreamSource() {
        return { connect: vi.fn() }
      }
      close() {
        return Promise.resolve()
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioContext)
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => stream) },
    })
    const mic = createMicMonitor()
    await mic.start()
    expect(mic.active).toBe(true)
    expect(mic.levels(2).every((value) => value > 0)).toBe(true)
    mic.stop()
    expect(stop).toHaveBeenCalled()
  })
})
