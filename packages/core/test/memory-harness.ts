import { GameService } from "../src/index.ts";
import { memoryStore } from "../src/memory-store.ts";
import { NOW, TEST_CONFIG, type Harness } from "./contract.ts";

export async function memoryHarness(): Promise<Harness> {
  const files = new Map<number, string>();
  let n = 0;
  const api = new GameService({
    store: memoryStore(),
    images: { put: async () => {} },
    configs: {
      read: async (y) => files.get(y) ?? null,
      write: async (y, c) => { files.set(y, JSON.stringify(c)); },
    },
    env: { now: () => NOW, newId: () => `id-${++n}` },
    defaultConfig: TEST_CONFIG,
  });
  await api.getBoard();
  return { api, writeConfig: async (y, t) => { files.set(y, t); } };
}
