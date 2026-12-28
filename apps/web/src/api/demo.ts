import { boardConfigSchema, GameService, fiscalYear, type GameApi, type ImageInfo, type ImageKind } from "@anken/core";
import defaultBoard from "@anken/core/default-board.json";
import { emptySnapshot, SnapshotStore, type Snapshot } from "@anken/core/memory";

/** 境目①のデモ側：ブラウザの中で業務ルールを直接呼び、localStorage に保存する */
const PREFIX = "anken-sugoroku-demo:";
const DATA = `${PREFIX}data`;

export async function createDemoApi(storage: Storage = localStorage): Promise<GameApi> {
  const channel = new Set<() => void>();
  const put = (key: string, value: string) => {
    try {
      storage.setItem(key, value);
    } catch {
      throw new Error("ブラウザに保存できる量を超えました。小さい画像を使うか、デモを初めからやり直してください");
    }
  };
  const load = (): Snapshot => JSON.parse(storage.getItem(DATA) ?? "null") ?? emptySnapshot();
  const store = new SnapshotStore(load, (s) => put(DATA, JSON.stringify(s)));
  // 共有フォルダーなどの http で開いたときは randomUUID が使えない
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

  let clock = () => new Date();
  const game = new GameService({
    store,
    images: {
      put: async (id, type, bytes) => {
        let binary = "";
        for (const b of bytes) binary += String.fromCharCode(b);
        put(`${PREFIX}image:${id}`, `data:${type};base64,${btoa(binary)}`);
      },
    },
    configs: {
      read: async (year) => storage.getItem(`${PREFIX}board:${year}`),
      write: async (year, config) => put(`${PREFIX}board:${year}`, JSON.stringify(config)),
    },
    env: { now: () => clock(), newId },
    defaultConfig: boardConfigSchema.parse(defaultBoard),
  });

  if (!storage.getItem(DATA)) {
    await seed(game, store, (id, url) => put(`${PREFIX}image:${id}`, url), (now) => { clock = now; });
  }

  // 変更する操作のあとに知らせる
  const changing = <A extends unknown[], T>(f: (...args: A) => Promise<T>) => async (...args: A): Promise<T> => {
    const result = await f(...args);
    for (const listener of channel) listener();
    return result;
  };
  return {
    getBoard: (year) => game.getBoard(year),
    getHistory: (id) => game.getHistory(id),
    listImages: (kind) => game.listImages(kind),
    addPiece: changing((year, input) => game.addPiece(year, input)),
    updatePiece: changing((id, input) => game.updatePiece(id, input)),
    movePiece: changing((id, to) => game.movePiece(id, to)),
    deletePiece: changing((id) => game.deletePiece(id)),
    editComment: changing((id, comment) => game.editComment(id, comment)),
    deleteHistory: changing((id) => game.deleteHistory(id)),
    startNextYear: changing((input) => game.startNextYear(input)),
    carryOver: changing((id) => game.carryOver(id)),
    registerImage: changing((year, kind, name, bytes) => game.registerImage(year, kind, name, bytes)),
    imageUrl: (id) => storage.getItem(`${PREFIX}image:${id}`) ?? "",
    subscribe(onChange) {
      const other = (e: StorageEvent) => { if (e.key?.startsWith(PREFIX)) onChange(); };
      channel.add(onChange);
      window.addEventListener("storage", other); // 別のタブでの変更
      return () => {
        channel.delete(onChange);
        window.removeEventListener("storage", other);
      };
    },
  };
}

export function resetDemo(storage: Storage = localStorage): void {
  for (const key of Object.keys(storage)) if (key.startsWith(PREFIX)) storage.removeItem(key);
}

const svg = (background: string, inner: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="8" fill="${background}"/>${inner}</svg>`,
  )}`;
const stroke = (d: string, color = "#fff") =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;

const SAMPLES: { kind: ImageKind; name: string; url: string }[] = [
  { kind: "project", name: "プリンター", url: svg("#dfe7ee", stroke("M14 20V9h20v11M10 20h28v14h-6M16 34h-6V20M16 28h16v12H16z", "#2f5d8a")) },
  { kind: "project", name: "カメラ", url: svg("#efe3d3", stroke("M8 16h8l4-6h8l4 6h8v22H8zM24 33a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "#8a4b2f")) },
  { kind: "project", name: "センサー", url: svg("#e0ecdf", stroke("M24 28a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM14 34a14 14 0 0 1 0-20M34 14a14 14 0 0 1 0 20", "#2f7d5b")) },
  { kind: "skill", name: "クラウド", url: svg("#3b7ea1", stroke("M15 34h19a7 7 0 0 0 1-14 11 11 0 0 0-21-1 8 8 0 0 0 1 15z")) },
  { kind: "skill", name: "AI", url: svg("#7a5195", stroke("M24 10v28M12 17l24 14M36 17L12 31")) },
  { kind: "skill", name: "組み込み", url: svg("#4a5a50", stroke("M16 16h16v16H16zM20 8v8M28 8v8M20 32v8M28 32v8M8 20h8M8 28h8M32 20h8M32 28h8")) },
];

/** 触ってすぐ分かるように、去年度と今年度の見本を入れておく。どれも架空の案件 */
async function seed(
  game: GameService,
  store: SnapshotStore,
  putImage: (id: string, url: string) => void,
  setClock: (now: () => Date) => void,
) {
  const today = new Date();
  const thisYear = fiscalYear(today);
  const lastYear = thisYear - 1;
  /** 見本の履歴の日付。未来にはしない */
  let date = new Date(lastYear, 4, 11, 10, 15);
  setClock(() => new Date(Math.min(date.getTime(), today.getTime())));
  const next = (days: number) => { date = new Date(date.getTime() + days * 86_400_000); };

  await game.getBoard(); // 去年度の盤面から始める
  const id: Record<string, string> = {};
  await store.transaction(async (r) => {
    for (const { kind, name, url } of SAMPLES) {
      const image: ImageInfo = { id: `sample-${kind}-${name}`, kind, name, type: "image/svg+xml", current: true };
      putImage(image.id, url);
      await r.images.save(image);
      id[name] = image.id;
    }
  });
  const add = async (year: number, name: string, project: string, skill: string, moves: [number, string?][]) => {
    const piece = await game.addPiece(year, { name, projectImageId: id[project]!, skillImageId: id[skill]! });
    for (const [to, comment] of moves) {
      next(14);
      await game.movePiece(piece.id, to);
      if (comment) {
        const [latest] = (await game.getHistory(piece.id))[0]!.entries;
        await game.editComment(latest!.id, comment);
      }
    }
    return piece;
  };
  await add(lastYear, "印刷速度の改善", "プリンター", "組み込み", [[1], [2], [11, "予定どおり完了"]]);
  const long = await add(lastYear, "遠隔監視の試作", "センサー", "クラウド", [[1], [2], [7, "部品の到着待ちで遅れ"]]);
  date = new Date(thisYear, 3, 6, 10, 15);
  await game.startNextYear({ currentYear: lastYear, pieceIds: [long.id] });
  await add(thisYear, "写真の自動補正", "カメラ", "AI", [[1], [2]]);
  await add(thisYear, "故障の予測", "プリンター", "AI", [[1], [4, "仕様の確認が止まっている"]]);
  await add(thisYear, "写真のバックアップ", "カメラ", "クラウド", []);
  setClock(() => new Date());
}
