import { describe, expect, it, vi } from 'vitest'
import { keepScreenAwake } from './keepAwake.ts'

class FakeSentinel {
  released = false
  release = vi.fn(async () => {
    this.released = true
  })
}

function host(wakeLock?: { request: (type: 'screen') => Promise<FakeSentinel> }) {
  const listeners = new Set<() => void>()
  let visibilityState: DocumentVisibilityState = 'visible'
  return {
    wakeLock,
    get visibilityState() {
      return visibilityState
    },
    set visibilityState(next: DocumentVisibilityState) {
      visibilityState = next
    },
    addEventListener: (_type: 'visibilitychange', listener: () => void) => {
      listeners.add(listener)
    },
    removeEventListener: (_type: 'visibilitychange', listener: () => void) => {
      listeners.delete(listener)
    },
    show() {
      visibilityState = 'visible'
      for (const listener of listeners) listener()
    },
    hide() {
      visibilityState = 'hidden'
      for (const listener of listeners) listener()
    },
  }
}

describe('keep screen awake', () => {
  it('does nothing when the browser has no wake lock', () => {
    const page = host()
    const stop = keepScreenAwake(page)
    stop()
    page.show()
  })

  it('holds the screen on, and asks again after the page returns', async () => {
    const first = new FakeSentinel()
    const second = new FakeSentinel()
    const request = vi.fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second)
    const page = host({ request })
    const stop = keepScreenAwake(page)
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    page.hide()
    first.released = true
    page.show()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2))
    page.show()
    expect(request).toHaveBeenCalledTimes(2)
    stop()
    expect(second.release).toHaveBeenCalled()
    page.show()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('skips a new request while one lock is still held', async () => {
    const sentinel = new FakeSentinel()
    const request = vi.fn().mockResolvedValue(sentinel)
    const page = host({ request })
    const stop = keepScreenAwake(page)
    await vi.waitFor(() => expect(sentinel.release).not.toHaveBeenCalled())
    page.show()
    expect(request).toHaveBeenCalledTimes(1)
    sentinel.released = true
    stop()
    expect(sentinel.release).not.toHaveBeenCalled()
  })

  it('releases a lock that arrives after play has ended', async () => {
    let finish: (sentinel: FakeSentinel) => void = () => undefined
    const request = vi.fn(
      () =>
        new Promise<FakeSentinel>((resolve) => {
          finish = resolve
        }),
    )
    const page = host({ request })
    const stop = keepScreenAwake(page)
    page.show()
    expect(request).toHaveBeenCalledTimes(1)
    stop()
    const late = new FakeSentinel()
    finish(late)
    await vi.waitFor(() => expect(late.release).toHaveBeenCalled())
  })

  it('ignores a refused lock and does not request one while hidden', async () => {
    const request = vi.fn().mockRejectedValue(new Error('not allowed'))
    const page = host({ request })
    page.visibilityState = 'hidden'
    const stop = keepScreenAwake(page)
    expect(request).not.toHaveBeenCalled()
    page.show()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    page.hide()
    await Promise.resolve()
    page.show()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2))
    stop()
  })

  it('asks again if the page comes back while a request is still open', async () => {
    let fail: (reason: Error) => void = () => undefined
    const held = new FakeSentinel()
    const request = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<FakeSentinel>((_resolve, reject) => {
            fail = reject
          }),
      )
      .mockResolvedValue(held)
    const page = host({ request })
    const stop = keepScreenAwake(page)
    page.hide()
    page.show()
    expect(request).toHaveBeenCalledTimes(1)
    fail(new Error('hidden'))
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2))
    stop()
    expect(held.release).toHaveBeenCalled()
  })

  it('uses the browser page when no host is passed', async () => {
    const sentinel = new FakeSentinel()
    const request = vi.fn().mockResolvedValue(sentinel)
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request },
    })
    const stop = keepScreenAwake()
    await vi.waitFor(() => expect(request).toHaveBeenCalledWith('screen'))
    stop()
    expect(sentinel.release).toHaveBeenCalled()
    Reflect.deleteProperty(navigator, 'wakeLock')
  })
})
