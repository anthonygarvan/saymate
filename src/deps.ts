import { createFakeEngine } from './engine/fakeEngine.ts'
import { createStockfishClient } from './engine/stockfishClient.ts'
import type { ChessEngine } from './engine/types.ts'
import { isE2eMode, isRandomTestGame } from './game/query.ts'
import { createSpeaker, type Speaker } from './voice/speak.ts'

export type AppDeps = {
  createEngine: () => ChessEngine
  speaker: Speaker
}

export function productionDeps(): AppDeps {
  if (typeof window !== 'undefined' && isE2eMode(window.location.search)) {
    const autoGame = isRandomTestGame(window.location.search)
    return {
      createEngine: () =>
        createFakeEngine(autoGame ? ['f2f3', 'e7e5', 'g2g4', 'd8h4'] : ['e2e4', 'e7e5', 'g1f3', 'b8c6']),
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
