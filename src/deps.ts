import { createFakeEngine } from './engine/fakeEngine.ts'
import { createStockfishClient } from './engine/stockfishClient.ts'
import type { ChessEngine } from './engine/types.ts'
import { createSpeaker, type Speaker } from './voice/speak.ts'

export type AppDeps = {
  createEngine: () => ChessEngine
  speaker: Speaker
}

export function productionDeps(): AppDeps {
  if (typeof window !== 'undefined' && window.location.search.includes('e2e=1')) {
    return {
      createEngine: () => createFakeEngine(['e2e4', 'e7e5', 'g1f3', 'b8c6']),
      speaker: {
        speak: async () => undefined,
        cancel: () => undefined,
      },
    }
  }
  return {
    createEngine: () => createStockfishClient(),
    speaker: createSpeaker(),
  }
}
