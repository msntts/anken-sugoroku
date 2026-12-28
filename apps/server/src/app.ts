import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { GameError, imageKindSchema, MAX_IMAGE_BYTES, type GameOperations, type ImageKind } from "@anken/core";

const STATUS = { invalid: 400, notFound: 404, conflict: 409 } as const;

export class Changes {
  readonly #listeners = new Set<() => void>();
  notify(): void {
    for (const listener of this.#listeners) listener();
  }
  listen(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

export interface ImageReader {
  get(id: string): Promise<Uint8Array | null>;
}

export function createApp(game: GameOperations, images: ImageReader, changes: Changes): Hono {
  const app = new Hono();
  const api = new Hono();

  api.use(async (c, next) => {
    if (c.req.method === "GET") return next();
    // ログインがないので、ほかのサイトのページから書き換えられるのを防ぐ
    const origin = c.req.header("origin");
    if (origin && URL.parse(origin)?.host !== c.req.header("host")) {
      return c.json({ kind: "invalid", message: "ほかのサイトからは操作できません" }, 403);
    }
    await next();
    if (c.res.ok) changes.notify();
  });
  api.use(bodyLimit({
    maxSize: MAX_IMAGE_BYTES + 1024,
    onError: (c) => c.json({ kind: "invalid", message: "画像は5MBまでです" }, 413),
  }));

  const integer = (value: string | undefined): number => {
    const n = Number(value);
    if (!value || !Number.isSafeInteger(n)) throw new GameError("invalid", "年度の指定が正しくありません");
    return n;
  };
  const kind = (value: string | undefined): ImageKind => {
    const result = imageKindSchema.safeParse(value);
    if (!result.success) throw new GameError("invalid", "絵の種類が正しくありません");
    return result.data;
  };
  const body = async (c: { req: { json(): Promise<unknown> } }) => {
    const value = await c.req.json().catch(() => null);
    if (typeof value !== "object" || value === null) throw new GameError("invalid", "入力が正しくありません");
    return value as never;
  };

  api.get("/board", async (c) => {
    const year = c.req.query("year");
    return c.json(await game.getBoard(year === undefined ? undefined : integer(year)));
  });
  api.post("/years", async (c) => c.json({ year: await game.startNextYear(await body(c)) }, 201));
  api.post("/years/:year/pieces", async (c) => c.json(await game.addPiece(integer(c.req.param("year")), await body(c)), 201));
  api.put("/pieces/:id", async (c) => c.json(await game.updatePiece(c.req.param("id"), await body(c))));
  api.delete("/pieces/:id", async (c) => {
    await game.deletePiece(c.req.param("id"));
    return c.body(null, 204);
  });
  api.post("/pieces/:id/move", async (c) => {
    const { toSquareId } = (await body(c)) as { toSquareId: number };
    return c.json(await game.movePiece(c.req.param("id"), toSquareId));
  });
  api.post("/pieces/:id/carry-over", async (c) => c.json(await game.carryOver(c.req.param("id")), 201));
  api.get("/pieces/:id/history", async (c) => c.json(await game.getHistory(c.req.param("id"))));
  api.put("/histories/:id/comment", async (c) => {
    const { comment } = (await body(c)) as { comment: string };
    return c.json(await game.editComment(c.req.param("id"), comment));
  });
  api.delete("/histories/:id", async (c) => {
    await game.deleteHistory(c.req.param("id"));
    return c.body(null, 204);
  });
  api.get("/images", async (c) => c.json(await game.listImages(kind(c.req.query("kind")))));
  api.post("/years/:year/images", async (c) => {
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    return c.json(await game.registerImage(integer(c.req.param("year")), kind(c.req.query("kind")), c.req.query("name") ?? "", bytes), 201);
  });
  api.get("/images/:id", async (c) => {
    const bytes = await images.get(c.req.param("id"));
    if (!bytes) throw new GameError("notFound", "絵が見つかりません");
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": bytes[0] === 0x89 ? "image/png" : "image/jpeg",
      // 同じ番号の中身は変わらない
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    });
  });
  api.get("/events", (c) =>
    streamSSE(c, async (stream) => {
      const stop = changes.listen(() => void stream.writeSSE({ event: "changed", data: "" }));
      stream.onAbort(() => { stop(); });
      while (!stream.aborted) {
        await stream.writeSSE({ event: "ping", data: "" });
        await stream.sleep(20_000);
      }
    }),
  );
  api.notFound((c) => c.json({ kind: "notFound", message: "その API はありません" }, 404));

  app.route("/api", api);
  app.onError((error, c) => {
    if (error instanceof GameError) return c.json({ kind: error.kind, message: error.message }, STATUS[error.kind]);
    console.error(error);
    return c.json({ message: "サーバーで問題が起きました" }, 500);
  });
  return app;
}
