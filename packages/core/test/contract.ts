import { beforeEach, describe, expect, it } from "vitest";
import type { BoardConfig, GameOperations, ImageInfo, Piece } from "../src/index.ts";

/** domain/tests.md のテスト。デモ用と自宅サーバー用の両方に、同じものを流す */
export interface Harness {
  api: GameOperations;
  writeConfig(year: number, text: string): Promise<void>;
  close?(): Promise<void>;
}

export const NOW = new Date(2026, 11, 27, 10, 0, 0);
export const YEAR = 2026;

const square = (id: number, content: string) => ({
  id, content, x: 0, y: id * 100, width: 100, height: 80, color: "#fff", backgroundColor: "#000",
});
export const TEST_CONFIG: BoardConfig = {
  board: { width: 500, height: 500 },
  initialSquareId: 1,
  squares: [square(0, "START"), square(1, "計画中"), square(2, "順調"), square(3, "遅れ"), square(4, "見直し")],
  lines: [{ sourceId: 1, sourcePoint: "bottom", targetId: 2, targetPoint: "top", connectType: "direct" }],
};

export const png = (n = 0) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);

export function gameContract(name: string, create: () => Promise<Harness>) {
  describe(name, () => {
    let h: Harness;
    let api: GameOperations;
    let project: ImageInfo;
    let skill: ImageInfo;

    beforeEach(async () => {
      h = await create();
      api = h.api;
      project = await api.registerImage(YEAR, "project", "製品.png", png(1));
      skill = await api.registerImage(YEAR, "skill", "技術.png", png(2));
      return () => h.close?.();
    });

    const add = (name = "A社の案件") =>
      api.addPiece(YEAR, { name, projectImageId: project.id, skillImageId: skill.id });
    const find = async (id: string, year = YEAR) => (await api.getBoard(year)).pieces.find((p) => p.id === id);
    const write = (year: number, edit: (c: BoardConfig) => void) => {
      const c = structuredClone(TEST_CONFIG);
      edit(c);
      return h.writeConfig(year, JSON.stringify(c));
    };
    const without = (id: number) => (c: BoardConfig) => { c.squares = c.squares.filter((s) => s.id !== id); };
    const entries = async (p: Piece) => (await api.getHistory(p.id))[0]!.entries;
    const carried = async (from: Piece) =>
      (await api.getBoard(YEAR + 1)).pieces.find((p) => p.carriedFrom === from.id);

    describe("駒を置く・動かす", () => {
      it("T01 初期状態のマスに現れ、履歴はまだない", async () => {
        const p = await add();
        expect((await find(p.id))!.squareId).toBe(1);
        expect(await entries(p)).toEqual([]);
      });
      it("T02 初期状態のマスが設定になければ、一番上のマスに現れる", async () => {
        await write(YEAR, without(1));
        expect((await add()).squareId).toBe(0);
      });
      it("T03 線がないマスへも動かせて、履歴にマスの名前が残る", async () => {
        const p = await add();
        await api.movePiece(p.id, 4);
        expect((await find(p.id))!.squareId).toBe(4);
        expect(await entries(p)).toMatchObject([{ fromName: "計画中", toName: "見直し", comment: "" }]);
        expect(new Date((await entries(p))[0]!.at).getTime()).not.toBeNaN();
      });
      it("T04 初期状態のマスへ戻せる", async () => {
        const p = await add();
        await api.movePiece(p.id, 2);
        await api.movePiece(p.id, 1);
        expect((await find(p.id))!.squareId).toBe(1);
        expect((await entries(p)).map((e) => e.toName)).toEqual(["計画中", "順調"]);
      });
      it("T05 同じマスなら履歴は増えない", async () => {
        const p = await add();
        await api.movePiece(p.id, 1);
        expect(await entries(p)).toEqual([]);
      });
      it("T06 存在しないマスへは動かせない", async () => {
        const p = await add();
        await expect(api.movePiece(p.id, 99)).rejects.toMatchObject({ kind: "invalid" });
        expect((await find(p.id))!.squareId).toBe(1);
        expect(await entries(p)).toEqual([]);
      });
      it("T07 登録されていない絵や長すぎる案件名は断る。空の案件名は置ける", async () => {
        const bad = { name: "x", projectImageId: "ない", skillImageId: skill.id };
        await expect(api.addPiece(YEAR, bad)).rejects.toMatchObject({ kind: "invalid" });
        await expect(api.addPiece(YEAR, { ...bad, projectImageId: skill.id })).rejects.toMatchObject({ kind: "invalid" });
        await expect(add("あ".repeat(33))).rejects.toMatchObject({ kind: "invalid" });
        expect((await add("")).name).toBe("");
        expect((await add("あ".repeat(32))).name).toHaveLength(32);
      });
      it("T08 案件名と絵を変えても、位置と履歴は変わらない", async () => {
        const p = await add();
        await api.movePiece(p.id, 2);
        const other = await api.registerImage(YEAR, "project", "別の製品.png", png(3));
        await api.updatePiece(p.id, { name: "新しい名前", projectImageId: other.id, skillImageId: skill.id });
        expect(await find(p.id)).toMatchObject({ name: "新しい名前", projectImageId: other.id, squareId: 2 });
        expect(await entries(p)).toHaveLength(1);
      });
    });

    describe("マスの設定", () => {
      it("T10 T11 マスがなくなった駒は初期状態に戻り、履歴は増えず、名前も読める", async () => {
        const p = await add();
        const stay = await add("動かない駒");
        await api.movePiece(p.id, 3);
        await api.movePiece(stay.id, 2);
        await write(YEAR, without(3));
        expect((await find(p.id))!.squareId).toBe(1);
        expect((await find(stay.id))!.squareId).toBe(2);
        expect((await entries(p)).map((e) => e.toName)).toEqual(["遅れ"]);
      });
      it("T10 盤面を開き直す前に動かしても、初期状態から動いたことになる", async () => {
        const p = await add();
        await api.movePiece(p.id, 3);
        await write(YEAR, without(3));
        await api.movePiece(p.id, 2);
        expect((await entries(p))[0]).toMatchObject({ fromName: "計画中", toName: "順調" });
      });
      it("T12 設定の間違いでは駒が動かず、間違いを知らせる", async () => {
        const p = await add();
        await api.movePiece(p.id, 3);
        for (const text of ["{ こわれている", "{}", JSON.stringify({ ...TEST_CONFIG, squares: [] })]) {
          await h.writeConfig(YEAR, text);
          const board = await api.getBoard(YEAR);
          expect(board.configProblem).toBeTruthy();
          expect(board.config.squares).toHaveLength(5);
          expect(board.pieces.find((x) => x.id === p.id)!.squareId).toBe(3);
        }
        await write(YEAR, () => {});
        expect((await api.getBoard(YEAR)).configProblem).toBeNull();
      });
      it("T13 今年度のマスをなくしても、前の年度は変わらない", async () => {
        const p = await add();
        await api.movePiece(p.id, 3);
        await api.startNextYear({ currentYear: YEAR, pieceIds: [p.id] });
        await write(YEAR + 1, without(3));
        expect((await carried(p))!.squareId).toBe(1);
        expect((await find(p.id))!.squareId).toBe(3);
        expect((await api.getBoard(YEAR)).config.squares).toHaveLength(5);
      });
    });

    describe("履歴", () => {
      it("T20 コメントを書く、直す、空にする", async () => {
        const p = await add();
        await api.movePiece(p.id, 3);
        const id = (await entries(p))[0]!.id;
        for (const comment of ["部品待ち", "部品待ち（6月まで）", ""]) {
          await api.editComment(id, comment);
          expect((await entries(p))[0]!.comment).toBe(comment);
        }
        await expect(api.editComment(id, "あ".repeat(1001))).rejects.toMatchObject({ kind: "invalid" });
      });
      it("T21 履歴の行を消しても、駒の位置は変わらない", async () => {
        const p = await add();
        await api.movePiece(p.id, 2);
        await api.movePiece(p.id, 3);
        await api.deleteHistory((await entries(p))[0]!.id);
        expect((await entries(p)).map((e) => e.toName)).toEqual(["順調"]);
        expect((await find(p.id))!.squareId).toBe(3);
      });
      it("T22 駒を削除すると、駒も履歴も消える", async () => {
        const p = await add();
        const other = await add("残る駒");
        await api.movePiece(p.id, 2);
        await api.movePiece(other.id, 2);
        const historyId = (await entries(p))[0]!.id;
        await api.deletePiece(p.id);
        expect(await find(p.id)).toBeUndefined();
        await expect(api.getHistory(p.id)).rejects.toMatchObject({ kind: "notFound" });
        await expect(api.editComment(historyId, "x")).rejects.toMatchObject({ kind: "notFound" });
        expect(await entries(other)).toHaveLength(1);
      });
    });

    describe("年度の切り替え", () => {
      it("T30 選んだ駒だけが、同じマスに現れる", async () => {
        const a = await add("続く");
        const b = await add("終わった");
        await api.movePiece(a.id, 3);
        expect(await api.startNextYear({ currentYear: YEAR, pieceIds: [a.id] })).toBe(YEAR + 1);
        const board = await api.getBoard();
        expect(board).toMatchObject({ year: YEAR + 1, latestYear: YEAR + 1, years: [YEAR + 1, YEAR], configProblem: null });
        expect(board.config).toEqual(TEST_CONFIG);
        expect(board.pieces).toMatchObject([{ name: "続く", squareId: 3, carriedFrom: a.id }]);
        expect((await api.getBoard(YEAR)).carryableIds).toEqual([b.id]);
      });
      it("T31 【守るルール】切り替えても、前の年度の駒と履歴は残る", async () => {
        const a = await add("引き継ぐ");
        const b = await add("引き継がない");
        for (const p of [a, b]) {
          await api.movePiece(p.id, 2);
          await api.movePiece(p.id, 3);
        }
        const before = [(await api.getBoard(YEAR)).pieces, await entries(a), await entries(b)];
        await api.startNextYear({ currentYear: YEAR, pieceIds: [a.id] });
        await api.movePiece((await carried(a))!.id, 4);
        await api.startNextYear({ currentYear: YEAR + 1, pieceIds: [] });
        expect([(await api.getBoard(YEAR)).pieces, await entries(a), await entries(b)]).toEqual(before);
      });
      it("T32 引き継いだ駒から、前の年度の履歴もたどれる", async () => {
        const a = await add();
        await api.movePiece(a.id, 3);
        await api.startNextYear({ currentYear: YEAR, pieceIds: [a.id] });
        const c = (await carried(a))!;
        await api.movePiece(c.id, 2);
        const history = await api.getHistory(c.id);
        expect(history.map((s) => [s.year, s.entries.map((e) => e.toName)])).toEqual([[YEAR + 1, ["順調"]], [YEAR, ["遅れ"]]]);
      });
      it("T33 選び忘れた駒を後から引き継げる。二重には引き継げない", async () => {
        const a = await add();
        await api.movePiece(a.id, 3);
        await api.startNextYear({ currentYear: YEAR, pieceIds: [] });
        expect(await api.carryOver(a.id)).toMatchObject({ year: YEAR + 1, squareId: 3, carriedFrom: a.id });
        await expect(api.carryOver(a.id)).rejects.toMatchObject({ kind: "conflict" });
        expect((await api.getBoard()).pieces).toHaveLength(1);
      });
      it("T33 引き継げるのは1つ前の年度の駒だけ", async () => {
        const a = await add();
        await expect(api.carryOver(a.id)).rejects.toMatchObject({ kind: "invalid" });
        await api.startNextYear({ currentYear: YEAR, pieceIds: [] });
        await api.startNextYear({ currentYear: YEAR + 1, pieceIds: [] });
        await expect(api.carryOver(a.id)).rejects.toMatchObject({ kind: "invalid" });
        expect((await api.getBoard(YEAR)).carryableIds).toEqual([]);
      });
      it("T34 引き継ぎ先に同じマスがなければ、初期状態に現れる", async () => {
        const a = await add();
        await api.movePiece(a.id, 3);
        await write(YEAR + 1, without(3));
        await api.startNextYear({ currentYear: YEAR, pieceIds: [a.id] });
        expect((await carried(a))!.squareId).toBe(1);
      });
      it("T35 引き継いだ駒を消しても、前の年度は残る", async () => {
        const a = await add();
        await api.movePiece(a.id, 3);
        await api.startNextYear({ currentYear: YEAR, pieceIds: [a.id] });
        await api.deletePiece((await carried(a))!.id);
        expect((await find(a.id))!.squareId).toBe(3);
        expect(await entries(a)).toHaveLength(1);
        await api.carryOver(a.id);
        expect(await carried(a)).toBeDefined();
      });
      it("T36 前の年度でも動かせて、消せる。今の年度の駒は変わらない", async () => {
        const a = await add();
        await api.startNextYear({ currentYear: YEAR, pieceIds: [a.id] });
        await api.movePiece(a.id, 4);
        expect((await find(a.id))!.squareId).toBe(4);
        expect((await carried(a))!.squareId).toBe(1);
        await api.deletePiece(a.id);
        const c = (await carried(a))!;
        expect((await api.getHistory(c.id)).map((s) => s.year)).toEqual([YEAR + 1]);
      });
      it("T37 2人が同時に切り替えても、年度は1つしか進まない", async () => {
        const input = { currentYear: YEAR, pieceIds: [] };
        const results = await Promise.allSettled([api.startNextYear(input), api.startNextYear(input)]);
        expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
        expect((await api.getBoard()).latestYear).toBe(YEAR + 1);
      });
      it("T38 途中で失敗したら、何も変わらない", async () => {
        const a = await add();
        await expect(api.startNextYear({ currentYear: YEAR, pieceIds: [a.id, "ない"] })).rejects.toMatchObject({ kind: "notFound" });
        expect(await api.getBoard()).toMatchObject({ latestYear: YEAR, years: [YEAR] });
        await expect(api.getBoard(YEAR + 1)).rejects.toMatchObject({ kind: "notFound" });
      });
      it("T39 前の年度の盤面にも新しい駒を置けて、あとから引き継げる", async () => {
        await api.startNextYear({ currentYear: YEAR, pieceIds: [] });
        const p = await add("あとから置いた駒");
        expect(await find(p.id)).toMatchObject({ year: YEAR, squareId: 1, carriedFrom: null });
        expect((await api.getBoard()).pieces).toEqual([]);
        await api.carryOver(p.id);
        expect(await carried(p)).toMatchObject({ name: "あとから置いた駒", squareId: 1 });
      });
      it("T62 新しい年度の盤面に置いた駒は、その年度にだけ現れ、履歴も残る", async () => {
        const old = await add("前の年度の駒");
        await api.startNextYear({ currentYear: YEAR, pieceIds: [] });
        const p = await api.addPiece(YEAR + 1, { name: "新しい駒", projectImageId: project.id, skillImageId: skill.id });
        await api.movePiece(p.id, 3);
        expect((await api.getBoard()).pieces).toMatchObject([{ id: p.id, year: YEAR + 1, squareId: 3, carriedFrom: null }]);
        expect((await api.getHistory(p.id)).map((s) => [s.year, s.entries.map((e) => e.toName)])).toEqual([[YEAR + 1, ["遅れ"]]]);
        expect((await api.getBoard(YEAR)).pieces).toEqual([old]);
        expect(await entries(old)).toEqual([]);
      });
    });

    describe("絵の登録", () => {
      it("T40 製品の絵と技術の絵は別々の一覧に出る", async () => {
        expect((await api.listImages("project")).map((i) => i.name)).toEqual(["製品.png"]);
        expect((await api.listImages("skill")).map((i) => i.name)).toEqual(["技術.png"]);
      });
      it("T41 画像でないファイル、大きすぎるファイルは断る", async () => {
        await expect(api.registerImage(YEAR, "project", "a.png", new TextEncoder().encode("<svg>"))).rejects.toMatchObject({ kind: "invalid" });
        const big = new Uint8Array(5 * 1024 * 1024 + 1);
        big.set(png());
        await expect(api.registerImage(YEAR, "project", "a.png", big)).rejects.toMatchObject({ kind: "invalid" });
        expect(await api.listImages("project")).toHaveLength(1);
      });
      it("T42 新しい年度の盤面から同じ名前で登録し直すと、その年度の駒だけ新しい絵になる", async () => {
        const a = await add();
        await api.startNextYear({ currentYear: YEAR, pieceIds: [a.id] });
        const next = await api.registerImage(YEAR + 1, "project", "製品.png", png(9));
        expect((await api.listImages("project")).map((i) => i.id)).toEqual([next.id]);
        expect((await carried(a))!.projectImageId).toBe(next.id);
        expect((await find(a.id))!.projectImageId).toBe(project.id);
        // 前の年度の駒は、元の絵のまま名前だけ直せる
        await api.updatePiece(a.id, { name: "直した", projectImageId: project.id, skillImageId: skill.id });
        expect((await find(a.id))!.name).toBe("直した");
      });
      it("T43 前の年度の盤面から登録し直すと、その年度だけ変わる。あとから新しい年度でも変えられる", async () => {
        const a = await add();
        await api.startNextYear({ currentYear: YEAR, pieceIds: [a.id] });
        const second = await api.registerImage(YEAR, "project", "製品.png", png(8));
        expect((await find(a.id))!.projectImageId).toBe(second.id);
        expect((await carried(a))!.projectImageId).toBe(project.id);
        // 新しい年度の駒は2つ前の絵を使っている。それでも差し替わる
        const third = await api.registerImage(YEAR + 1, "project", "製品.png", png(9));
        expect((await carried(a))!.projectImageId).toBe(third.id);
        expect((await find(a.id))!.projectImageId).toBe(second.id);
        // 種類や名前が違う絵は巻き込まない
        await api.registerImage(YEAR, "skill", "製品.png", png(7));
        await api.registerImage(YEAR, "project", "別の製品.png", png(6));
        expect(await find(a.id)).toMatchObject({ projectImageId: second.id, skillImageId: skill.id });
      });
      it("T43 盤面のない年度からは登録できず、一覧も変わらない", async () => {
        await expect(api.registerImage(YEAR + 5, "project", "製品.png", png(9))).rejects.toMatchObject({ kind: "notFound" });
        expect((await api.listImages("project")).map((i) => i.id)).toEqual([project.id]);
      });
    });
  });
}
