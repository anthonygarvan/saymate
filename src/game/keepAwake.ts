type Sentinel = {
  readonly released: boolean
  release(): Promise<void>
}

type WakeLock = {
  request(type: 'screen'): Promise<Sentinel>
}

type Host = {
  wakeLock?: WakeLock
  visibilityState: DocumentVisibilityState
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

function browserHost(): Host {
  const wakeLock = 'wakeLock' in navigator ? navigator.wakeLock : undefined
  return {
    wakeLock,
    get visibilityState() {
      return document.visibilityState
    },
    addEventListener: (type, listener) => document.addEventListener(type, listener),
    removeEventListener: (type, listener) => document.removeEventListener(type, listener),
  }
}

/**
 * Asks the browser to keep the screen on while the page is visible.
 * The lock is released when the page is hidden, so it is requested again
 * when the page comes back. Returns a function that lets the screen sleep.
 */
export function keepScreenAwake(host: Host = browserHost()): () => void {
  if (!host?.wakeLock) return () => undefined

  const wakeLock = host.wakeLock
  let wanted = true
  let sentinel: Sentinel | null = null
  let pending = false
  let again = false

  const request = () => {
    if (!wanted || host.visibilityState !== 'visible') return
    if (sentinel && !sentinel.released) return
    if (pending) {
      again = true
      return
    }
    pending = true
    void wakeLock
      .request('screen')
      .then((next) => {
        if (!wanted) {
          void next.release()
          return
        }
        sentinel = next
      })
      .catch(() => undefined)
      .finally(() => {
        pending = false
        if (!again) return
        again = false
        request()
      })
  }

  const onVisibility = () => {
    if (host.visibilityState === 'visible') request()
  }

  host.addEventListener('visibilitychange', onVisibility)
  request()

  return () => {
    wanted = false
    host.removeEventListener('visibilitychange', onVisibility)
    const held = sentinel
    sentinel = null
    if (held && !held.released) void held.release()
  }
}
