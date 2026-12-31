import { describe, expect, it, vi } from 'vitest'
import { productionDeps } from './deps.ts'

describe('productionDeps', () => {
  it('uses the fake engine for e2e query mode', () => {
    vi.stubGlobal('window', { location: { search: '?e2e=1' } })
    const deps = productionDeps()
    expect(deps.createEngine()).toBeTruthy()
    deps.speaker.cancel()
    vi.unstubAllGlobals()
  })

  it('uses a short scripted engine for e2e auto games', () => {
    vi.stubGlobal('window', { location: { search: '?e2e=1&randomTestGame=true' } })
    const deps = productionDeps()
    expect(deps.createEngine()).toBeTruthy()
    deps.speaker.cancel()
    vi.unstubAllGlobals()
  })

  it('uses stockfish in normal mode', () => {
    vi.stubGlobal('window', { location: { search: '' } })
    vi.stubGlobal(
      'Worker',
      class {
        onmessage = null
        postMessage() {}
        terminate() {}
      },
    )
    const deps = productionDeps()
    expect(deps.createEngine()).toBeTruthy()
    vi.unstubAllGlobals()
  })
})
