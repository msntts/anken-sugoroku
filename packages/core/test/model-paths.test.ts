import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { png, TEST_CONFIG, YEAR, type Harness } from "./contract.ts";
import { memoryHarness } from "./memory-harness.ts";

/** domain/model.json から検査器が出した全経路を、実際の業務ルールで順に操作する */
interface Step { action: string; text: string; after: Record<string, string> }
const { paths } = JSON.parse(
  readFileSync(new URL("../../../domain/paths.json", import.meta.url), "utf8"),
) as { paths: { covers: string; steps: Step[] }[] };
const model = JSON.parse(readFileSync(new URL("../../../domain/model.json", import.meta.url), "utf8")) as {
  actions: { id: string }[];
};

class World {
  pieceId = "";
  /** 案件の実際の状態。アプリの外にあるので、テストが覚えておく */
  actual = 1;
  ended = false;
  reviewed = false;
  moved = false;
  erased = false;
  readonly h: Harness;
  constructor(h: Harness) { this.h = h; }

  async run(action: string) {
    const { api } = this.h;
    const next = async () => (await api.getBoard()).pieces.find((p) => p.carriedFrom === this.pieceId);
    switch (action) {
      case "A1": {
        const p = await api.registerImage("project", "p.png", png(1));
        const s = await api.registerImage("skill", "s.png", png(2));
        this.pieceId = (await api.addPiece(YEAR, { name: "", projectImageId: p.id, skillImageId: s.id })).id;
        return;
      }
      case "A2": this.actual = 3; return;
      case "A3":
        await api.movePiece(this.pieceId, this.actual);
        this.moved = true; this.erased = false;
        return;
      case "A4": this.ended = true; return;
      case "A5": {
        // 乗っているマスを設定からなくす。実際の状態は、そのマスのまま変わらない
        const c = structuredClone(TEST_CONFIG);
        c.initialSquareId = 0;
        c.squares = c.squares.filter((s) => s.id !== this.actual);
        await this.h.writeConfig(YEAR, JSON.stringify(c));
        return;
      }
      case "A6":
        expect((await api.getHistory(this.pieceId))[0]!.entries.length).toBeGreaterThan(0);
        this.reviewed = true;
        return;
      case "A7": await api.startNextYear({ currentYear: YEAR, pieceIds: [this.pieceId] }); return;
      case "A8": await api.carryOver(this.pieceId); return;
      case "A9": await api.startNextYear({ currentYear: YEAR, pieceIds: [] }); return;
      case "A10": await api.deletePiece(this.pieceId); this.moved = false; return;
      case "A11": await api.deletePiece((await next())!.id); return;
      case "A12":
        for (const e of (await api.getHistory(this.pieceId))[0]!.entries) await api.deleteHistory(e.id);
        this.erased = true;
        return;
      case "A13":
        await api.movePiece(this.pieceId, 2);
        this.actual = 2; this.moved = true; this.erased = false;
        return;
      default: throw new Error(`操作 ${action} のテストがありません`);
    }
  }

  async state(): Promise<Record<string, string>> {
    const { api } = this.h;
    const piece = (await api.getBoard(YEAR)).pieces.find((p) => p.id === this.pieceId);
    const latest = await api.getBoard();
    const history = piece ? (await api.getHistory(this.pieceId))[0]!.entries : [];
    return {
      案件: !piece ? "なし" : this.ended ? "終了" : "進行中",
      駒の位置: piece && piece.squareId !== this.actual ? "古い" : "実態どおり",
      推移の履歴: history.length ? "あり" : "なし",
      年度: latest.year === YEAR ? "今年度" : "次の年度",
      次の年度の盤面の駒: latest.pieces.some((p) => p.carriedFrom === this.pieceId) ? "あり" : "なし",
      振り返り: this.reviewed ? "した" : "まだ",
      駒を動かしたこと: this.moved ? "ある" : "ない",
      人が履歴を消したこと: this.erased ? "ある" : "ない",
    };
  }
}

describe("モデルの経路", () => {
  it("paths.json が、今の model.json のすべての操作を通る", () => {
    expect(paths.map((p) => p.covers).sort()).toEqual(model.actions.map((a) => a.id).sort());
  });
  for (const path of paths) {
    it(`${path.covers}: ${path.steps.map((s) => s.action).join(" → ")}`, async () => {
      const world = new World(await memoryHarness());
      for (const step of path.steps) {
        await world.run(step.action);
        expect(await world.state(), step.text).toEqual(step.after);
      }
    });
  }
});
