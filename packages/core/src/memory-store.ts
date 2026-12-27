import type { HistoryEntry, ImageInfo, Piece, YearRecord } from "./model.ts";
import type { Repositories, Store } from "./ports.ts";

export interface Snapshot {
  years: Record<string, YearRecord>;
  pieces: Record<string, Piece>;
  histories: Record<string, HistoryEntry>;
  images: Record<string, ImageInfo>;
}

export const emptySnapshot = (): Snapshot => ({ years: {}, pieces: {}, histories: {}, images: {} });

/** 全データを1つにまとめて読み書きする保存先。デモとテストで使う */
export class SnapshotStore implements Store {
  readonly #load: () => Snapshot;
  readonly #save: (s: Snapshot) => void;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(load: () => Snapshot, save: (s: Snapshot) => void) {
    this.#load = load;
    this.#save = save;
  }

  transaction<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    const run = async () => {
      const before = this.#load();
      const s = structuredClone(before);
      const result = await work(repositories(s));
      if (JSON.stringify(s) !== JSON.stringify(before)) this.#save(s);
      return structuredClone(result);
    };
    const next = this.#queue.then(run, run);
    this.#queue = next.catch(() => {});
    return next;
  }
}

export function memoryStore(): Store {
  let data = emptySnapshot();
  return new SnapshotStore(() => data, (s) => { data = s; });
}

function repositories(s: Snapshot): Repositories {
  return {
    years: {
      list: async () => Object.values(s.years).map((y) => y.year),
      get: async (year) => s.years[year] ?? null,
      save: async (record) => { s.years[record.year] = record; },
    },
    pieces: {
      listByYear: async (year) => Object.values(s.pieces).filter((p) => p.year === year),
      get: async (id) => s.pieces[id] ?? null,
      save: async (piece) => { s.pieces[piece.id] = piece; },
      delete: async (id) => { delete s.pieces[id]; },
    },
    histories: {
      listByPiece: async (pieceId) => Object.values(s.histories).filter((h) => h.pieceId === pieceId).reverse(),
      get: async (id) => s.histories[id] ?? null,
      save: async (entry) => { s.histories[entry.id] = entry; },
      delete: async (id) => { delete s.histories[id]; },
      deleteByPiece: async (pieceId) => {
        for (const h of Object.values(s.histories)) if (h.pieceId === pieceId) delete s.histories[h.id];
      },
    },
    images: {
      listCurrent: async (kind) => Object.values(s.images).filter((i) => i.kind === kind && i.current),
      get: async (id) => s.images[id] ?? null,
      save: async (image) => { s.images[image.id] = image; },
    },
  };
}
