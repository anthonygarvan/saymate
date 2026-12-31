export type MicMonitor = {
  start(): Promise<void>
  stop(): void
  levels(count: number): number[]
  readonly active: boolean
}

type AudioContextLike = {
  createAnalyser(): AnalyserNode
  createMediaStreamSource(stream: MediaStream): MediaStreamAudioSourceNode
  close(): Promise<void>
}

export function createMicMonitor(
  mediaDevices: MediaDevices | undefined = globalThis.navigator?.mediaDevices,
  audioContextFactory: () => AudioContextLike = () => new AudioContext(),
): MicMonitor {
  let stream: MediaStream | null = null
  let context: AudioContextLike | null = null
  let analyser: AnalyserNode | null = null
  let active = false

  return {
    get active() {
      return active
    },
    async start() {
      if (active) return
      if (!mediaDevices?.getUserMedia) return
      try {
        stream = await mediaDevices.getUserMedia({ audio: true })
        context = audioContextFactory()
        analyser = context.createAnalyser()
        analyser.fftSize = 64
        context.createMediaStreamSource(stream).connect(analyser)
        active = true
      } catch {
        stream?.getTracks().forEach((track) => track.stop())
        stream = null
        context = null
        analyser = null
        active = false
      }
    },
    stop() {
      stream?.getTracks().forEach((track) => track.stop())
      void context?.close()
      stream = null
      context = null
      analyser = null
      active = false
    },
    levels(count: number) {
      if (!analyser || count <= 0) return Array.from({ length: Math.max(count, 0) }, () => 0)
      const data = new Uint8Array(analyser.frequencyBinCount)
      analyser.getByteFrequencyData(data)
      const bins = Math.max(1, Math.floor(data.length / count))
      return Array.from({ length: count }, (_, index) => {
        const start = index * bins
        let sum = 0
        for (let i = 0; i < bins; i++) sum += data[start + i] ?? 0
        return sum / bins / 255
      })
    },
  }
}
