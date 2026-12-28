import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHttpApi } from "@anken/core/http-client";
import { gameContract, NOW, png, TEST_CONFIG, YEAR } from "@anken/core/contract";
import { setupHomeServer } from "../src/setup.ts";

const options = { env: { now: () => NOW, newId: () => randomUUID() }, defaultConfig: TEST_CONFIG };
const newDir = () => mkdtemp(join(tmpdir(), "anken-test-"));
const remove = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 5 });

// 画面と同じ窓口 → HTTP → 業務ルール → SQLite とフォルダー、を通しで確かめる
gameContract("自宅サーバー（HTTP と SQLite）", async () => {
  const dir = await newDir();
  const server = setupHomeServer(dir, options);
  const api = createHttpApi((path, init) => server.app.request(path, init));
  await api.getBoard();
  return {
    api,
    writeConfig: (year, text) => writeFile(join(dir, "boards", `${year}.json`), text),
    close: async () => { await server.close(); await remove(dir); },
  };
});

describe("自宅サーバーだけのこと", () => {
  let dir: string;
  let server: ReturnType<typeof setupHomeServer>;
  beforeEach(async () => { dir = await newDir(); server = setupHomeServer(dir, options); });
  afterEach(async () => { await server.close(); await remove(dir); });

  const client = () => createHttpApi((path, init) => server.app.request(path, init));
  const addPiece = async () => {
    const api = client();
    await api.getBoard();
    const p = await api.registerImage(YEAR, "project", "../../危険な 名前.png", png(1));
    const s = await api.registerImage(YEAR, "skill", "s.png", png(2));
    return api.addPiece(YEAR, { name: "案件", projectImageId: p.id, skillImageId: s.id });
  };

  it("起動し直しても、駒と履歴と絵が残る", async () => {
    const piece = await addPiece();
    await client().movePiece(piece.id, 3);
    await server.close();
    server = setupHomeServer(dir, options);
    const board = await client().getBoard();
    expect(board.pieces).toMatchObject([{ id: piece.id, squareId: 3 }]);
    expect((await client().getHistory(piece.id))[0]!.entries).toHaveLength(1);
    const image = await server.app.request(client().imageUrl(piece.projectImageId));
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(png(1));
  });

  it("ほかのサイトからの書き込みは断る", async () => {
    const piece = await addPiece();
    const send = (origin: string) => server.app.request(`/api/pieces/${piece.id}`, {
      method: "DELETE", headers: { origin, host: "localhost:3000" },
    });
    expect((await send("https://evil.example")).status).toBe(403);
    expect((await send("null")).status).toBe(403);
    expect((await send("http://localhost:3000")).status).toBe(204);
  });

  it("おかしな入力でも、サーバーは落ちずに断る", async () => {
    const piece = await addPiece();
    const post = (path: string, body: string) => server.app.request(`/api${path}`, { method: "POST", body });
    expect((await post(`/pieces/${piece.id}/move`, "{")).status).toBe(400);
    expect((await post(`/pieces/${piece.id}/move`, '{"toSquareId":"3"}')).status).toBe(400);
    expect((await post("/years/abc/pieces", "{}")).status).toBe(400);
    expect((await server.app.request("/api/images/..%2F..%2Fanken.sqlite")).status).toBe(404);
    expect((await server.app.request("/api/board?year=1999")).status).toBe(404);
  });

  it("変更と、設定ファイルの書き換えを知らせる。失敗した操作では知らせない", async () => {
    const piece = await addPiece();
    let count = 0;
    server.changes.listen(() => { count++; });
    await client().movePiece(piece.id, 2);
    expect(count).toBe(1);
    await expect(client().movePiece(piece.id, 99)).rejects.toThrow();
    expect(count).toBe(1);
    await writeFile(join(dir, "boards", `${YEAR}.json`), JSON.stringify(TEST_CONFIG));
    await expect.poll(() => count, { timeout: 3000 }).toBeGreaterThan(1);
  });
});
