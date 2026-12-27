import { beforeEach, describe, expect, it, vi } from "vitest";
import { fiscalYear } from "@anken/core";
import { createDemoApi, resetDemo } from "../src/api/demo.ts";

class FakeStorage {
  limit = Infinity;
  setItem(key: string, value: string) {
    if (value.length > this.limit) throw new Error("QuotaExceededError");
    (this as Record<string, unknown>)[`${key}`] = value;
  }
  getItem(key: string) { return ((this as Record<string, unknown>)[key] as string | undefined) ?? null; }
  removeItem(key: string) { delete (this as Record<string, unknown>)[key]; }
}
let storage: FakeStorage;
const open = () => createDemoApi(storage as unknown as Storage);
beforeEach(() => { storage = new FakeStorage(); });

describe("デモ", () => {
  const year = fiscalYear(new Date());
  it("去年度と今年度の見本が入っていて、設定の警告は出ない", async () => {
    const api = await open();
    const now = await api.getBoard();
    const last = await api.getBoard(year - 1);
    expect(now).toMatchObject({ year, years: [year, year - 1], configProblem: null });
    expect(now.pieces).toHaveLength(4);
    expect(last).toMatchObject({ configProblem: null });
    expect(last.carryableIds).toHaveLength(1);
    for (const p of now.pieces) {
      expect(api.imageUrl(p.projectImageId)).toMatch(/^data:/);
      for (const s of await api.getHistory(p.id)) for (const e of s.entries) expect(Date.parse(e.at)).toBeLessThanOrEqual(Date.now());
    }
  });
  it("開き直しても残り、変更を知らせ、やり直すと見本に戻る", async () => {
    vi.stubGlobal("window", new EventTarget());
    const api = await open();
    const changed = vi.fn();
    const stop = api.subscribe(changed);
    const [piece] = (await api.getBoard()).pieces;
    await api.movePiece(piece!.id, 12);
    expect(changed).toHaveBeenCalledTimes(1);
    stop();
    expect((await (await open()).getBoard()).pieces.find((p) => p.id === piece!.id)!.squareId).toBe(12);
    resetDemo(storage as unknown as Storage);
    expect((await (await open()).getBoard()).pieces.some((p) => p.squareId === 12)).toBe(false);
    vi.unstubAllGlobals();
  });
  it("保存できる量を超えたら断り、それまでのデータは残る", async () => {
    const api = await open();
    storage.limit = 10;
    const [piece] = (await api.getBoard()).pieces;
    await expect(api.movePiece(piece!.id, 12)).rejects.toThrow("保存できる量");
    expect((await api.getBoard()).pieces.find((p) => p.id === piece!.id)!.squareId).toBe(piece!.squareId);
  });
});
