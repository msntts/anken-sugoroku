import { z } from "zod";
import {
  boardConfigSchema, commentInputSchema, fiscalYear, GameError, initialSquare, moveInputSchema, nextYearInputSchema, pieceInputSchema,
  type BoardConfig, type BoardView, type HistoryEntry, type HistorySection, type ImageInfo, type ImageKind, type NextYearInput,
  type Piece, type PieceInput, type YearRecord,
} from "./model.ts";
import type { BoardConfigFiles, Environment, GameOperations, ImageFiles, Repositories, Store } from "./ports.ts";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface GameDependencies {
  store: Store;
  images: ImageFiles;
  configs: BoardConfigFiles;
  env: Environment;
  defaultConfig: BoardConfig;
}

/** 業務ルール。デモでも本番でも、同じものが動く。 */
export class GameService implements GameOperations {
  readonly #d: GameDependencies;

  constructor(dependencies: GameDependencies) {
    this.#d = dependencies;
  }

  getBoard(year?: number): Promise<BoardView> {
    return this.#d.store.transaction(async (r) => {
      const latestYear = await this.#latestYear(r);
      const target = year ?? latestYear;
      const { config, problem } = await this.#loadConfig(r, target);
      const pieces = await r.pieces.listByYear(target);
      let carryableIds: string[] = [];
      if (target === latestYear - 1) {
        const carried = new Set((await r.pieces.listByYear(latestYear)).map((p) => p.carriedFrom));
        carryableIds = pieces.filter((p) => !carried.has(p.id)).map((p) => p.id);
      }
      const years = (await r.years.list()).sort((a, b) => b - a);
      return { year: target, latestYear, years, config, configProblem: problem, pieces, carryableIds };
    });
  }

  addPiece(year: number, input: PieceInput): Promise<Piece> {
    return this.#d.store.transaction(async (r) => {
      await this.#latestYear(r);
      const { config } = await this.#loadConfig(r, year);
      const valid = await this.#validatePiece(r, input);
      const piece: Piece = {
        ...valid, id: this.#d.env.newId(), year, squareId: initialSquare(config).id, carriedFrom: null,
      };
      await r.pieces.save(piece);
      return piece;
    });
  }

  updatePiece(pieceId: string, input: PieceInput): Promise<Piece> {
    return this.#d.store.transaction(async (r) => {
      const piece = await this.#piece(r, pieceId);
      const updated = { ...piece, ...(await this.#validatePiece(r, input, piece)) };
      await r.pieces.save(updated);
      return updated;
    });
  }

  movePiece(pieceId: string, toSquareId: number): Promise<Piece> {
    return this.#d.store.transaction(async (r) => {
      parse(moveInputSchema, { toSquareId });
      const { config } = await this.#loadConfig(r, (await this.#piece(r, pieceId)).year);
      const piece = await this.#piece(r, pieceId); // 設定の変更で位置が変わったかもしれないので読み直す
      const to = config.squares.find((s) => s.id === toSquareId);
      if (!to) throw new GameError("invalid", "そのマスはありません。盤面の設定が変わった可能性があります");
      if (piece.squareId === to.id) return piece;
      const from = config.squares.find((s) => s.id === piece.squareId)!;
      const moved = { ...piece, squareId: to.id };
      await r.pieces.save(moved);
      await r.histories.save({
        id: this.#d.env.newId(), pieceId, at: this.#d.env.now().toISOString(),
        fromName: from.content, toName: to.content, comment: "",
      });
      return moved;
    });
  }

  deletePiece(pieceId: string): Promise<void> {
    return this.#d.store.transaction(async (r) => {
      await this.#piece(r, pieceId);
      await r.histories.deleteByPiece(pieceId);
      await r.pieces.delete(pieceId);
    });
  }

  getHistory(pieceId: string): Promise<HistorySection[]> {
    return this.#d.store.transaction(async (r) => {
      const sections: HistorySection[] = [];
      let piece: Piece | null = await this.#piece(r, pieceId);
      while (piece) {
        sections.push({ year: piece.year, entries: await r.histories.listByPiece(piece.id) });
        piece = piece.carriedFrom ? await r.pieces.get(piece.carriedFrom) : null;
      }
      return sections;
    });
  }

  editComment(historyId: string, comment: string): Promise<HistoryEntry> {
    return this.#d.store.transaction(async (r) => {
      const valid = parse(commentInputSchema, { comment });
      const entry = { ...(await this.#history(r, historyId)), comment: valid.comment };
      await r.histories.save(entry);
      return entry;
    });
  }

  deleteHistory(historyId: string): Promise<void> {
    return this.#d.store.transaction(async (r) => {
      await this.#history(r, historyId);
      await r.histories.delete(historyId);
    });
  }

  startNextYear(input: NextYearInput): Promise<number> {
    return this.#d.store.transaction(async (r) => {
      const { currentYear, pieceIds } = parse(nextYearInputSchema, input);
      const latest = await this.#latestYear(r);
      if (latest !== currentYear) {
        throw new GameError("conflict", `ほかの人が先に${latest}年度へ切り替えました`);
      }
      const { config } = await this.#loadConfig(r, latest);
      const next = latest + 1;
      await r.years.save({ year: next, config });
      for (const id of new Set(pieceIds)) await this.#carry(r, id, next);
      // 新しい年度の設定ファイルが先に用意されていれば、それを使う。
      // 途中で失敗したときに書きかけのファイルを残さないよう、最後に書く
      if ((await this.#d.configs.read(next)) === null) await this.#d.configs.write(next, config);
      return next;
    });
  }

  carryOver(pieceId: string): Promise<Piece> {
    return this.#d.store.transaction(async (r) => this.#carry(r, pieceId, await this.#latestYear(r)));
  }

  listImages(kind: ImageKind): Promise<ImageInfo[]> {
    return this.#d.store.transaction(async (r) =>
      (await r.images.listCurrent(kind)).sort((a, b) => a.name.localeCompare(b.name, "ja")),
    );
  }

  async registerImage(year: number, kind: ImageKind, name: string, bytes: Uint8Array): Promise<ImageInfo> {
    const type = imageType(bytes);
    const trimmed = name.trim();
    if (!type) throw new GameError("invalid", "登録できるのは PNG と JPG の画像です");
    if (!trimmed || trimmed.length > 200) throw new GameError("invalid", "ファイル名が空か、長すぎます");
    if (bytes.length > MAX_IMAGE_BYTES) throw new GameError("invalid", "画像は5MBまでです");

    const image: ImageInfo = { id: this.#d.env.newId(), kind, name: trimmed, type, current: true };
    await this.#d.images.put(image.id, type, bytes);
    return this.#d.store.transaction(async (r) => {
      await this.#latestYear(r);
      if (!(await r.years.get(year))) throw new GameError("notFound", `${year}年度の盤面はありません`);
      const old = (await r.images.listCurrent(kind)).find((i) => i.name === trimmed);
      if (old) await r.images.save({ ...old, current: false });
      await r.images.save(image);
      // 開いている盤面の駒だけ新しい絵にする。ほかの年度の盤面で差し替えたあとだと、
      // 直前の絵より古い絵を使っている駒もあるので、番号ではなく名前で探す
      const key = kind === "project" ? "projectImageId" : "skillImageId";
      for (const piece of await r.pieces.listByYear(year)) {
        const used = await r.images.get(piece[key]);
        if (used?.name === trimmed) await r.pieces.save({ ...piece, [key]: image.id });
      }
      return image;
    });
  }

  async #carry(r: Repositories, pieceId: string, toYear: number): Promise<Piece> {
    const source = await this.#piece(r, pieceId);
    if (source.year !== toYear - 1) throw new GameError("invalid", "引き継げるのは、1つ前の年度の駒だけです");
    if ((await r.pieces.listByYear(toYear)).some((p) => p.carriedFrom === pieceId)) {
      throw new GameError("conflict", "この駒はもう引き継がれています");
    }
    const { config } = await this.#loadConfig(r, toYear);
    const squareId = config.squares.some((s) => s.id === source.squareId) ? source.squareId : initialSquare(config).id;
    const piece: Piece = { ...source, id: this.#d.env.newId(), year: toYear, squareId, carriedFrom: source.id };
    await r.pieces.save(piece);
    return piece;
  }

  /** いちばん新しい年度。初めて使うときは、今の年度を用意する */
  async #latestYear(r: Repositories): Promise<number> {
    const years = await r.years.list();
    if (years.length > 0) return Math.max(...years);
    const year = fiscalYear(this.#d.env.now());
    await r.years.save({ year, config: this.#d.defaultConfig });
    if ((await this.#d.configs.read(year)) === null) await this.#d.configs.write(year, this.#d.defaultConfig);
    return year;
  }

  /** 設定ファイルを読み、マスがなくなった駒を初期状態に戻す（履歴には残さない） */
  async #loadConfig(r: Repositories, year: number): Promise<{ config: BoardConfig; problem: string | null }> {
    const record = await r.years.get(year);
    if (!record) throw new GameError("notFound", `${year}年度の盤面はありません`);
    const read = parseConfig(await this.#d.configs.read(year));
    if ("problem" in read) return { config: record.config, problem: read.problem };
    if (JSON.stringify(read.config) !== JSON.stringify(record.config)) {
      const updated: YearRecord = { year, config: read.config };
      await r.years.save(updated);
      const ids = new Set(read.config.squares.map((s) => s.id));
      for (const piece of await r.pieces.listByYear(year)) {
        if (!ids.has(piece.squareId)) await r.pieces.save({ ...piece, squareId: initialSquare(read.config).id });
      }
    }
    return { config: read.config, problem: null };
  }

  async #validatePiece(r: Repositories, input: PieceInput, before?: Piece): Promise<PieceInput> {
    const valid = parse(pieceInputSchema, input);
    const check = async (id: string, kind: ImageKind, oldId?: string) => {
      const image = await r.images.get(id);
      // ほかの年度の盤面で登録し直された絵も、今使っている駒は使い続けてよい
      if (!image || image.kind !== kind || (!image.current && id !== oldId)) {
        throw new GameError("invalid", `${kind === "project" ? "製品" : "技術"}の絵が見つかりません。選び直してください`);
      }
    };
    await check(valid.projectImageId, "project", before?.projectImageId);
    await check(valid.skillImageId, "skill", before?.skillImageId);
    return valid;
  }

  async #piece(r: Repositories, id: string): Promise<Piece> {
    const piece = await r.pieces.get(id);
    if (!piece) throw new GameError("notFound", "駒が見つかりません。ほかの人が削除した可能性があります");
    return piece;
  }

  async #history(r: Repositories, id: string): Promise<HistoryEntry> {
    const entry = await r.histories.get(id);
    if (!entry) throw new GameError("notFound", "履歴が見つかりません。ほかの人が削除した可能性があります");
    return entry;
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new GameError("invalid", result.error.issues[0]?.message ?? "入力が正しくありません");
  return result.data;
}

function parseConfig(text: string | null): { config: BoardConfig } | { problem: string } {
  if (text === null) return { problem: "設定ファイルが見つかりません" };
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { problem: "JSON の書き方が間違っています" };
  }
  const result = boardConfigSchema.safeParse(json);
  if (result.success) return { config: result.data };
  const issue = result.error.issues[0]!;
  return { problem: `${issue.path.join(".") || "全体"}: ${issue.message}` };
}

/** 拡張子ではなく中身で判断する */
function imageType(b: Uint8Array): string | null {
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}
