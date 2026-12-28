import { describe, expect, it } from "vitest";
import { boardConfigSchema, type Line, type Square } from "@anken/core";
import defaultBoard from "@anken/core/default-board.json";
import { evenly, layoutRoads, pointOn } from "../src/ui/lines.ts";
import { layoutScenery } from "../src/ui/scenery.ts";

const square = (id: number, x: number, y: number, width = 100, height = 100): Square =>
  ({ id, x, y, width, height, content: "", color: "#000000", backgroundColor: "#ffffff" });
const line = (sourceId: number, sourcePoint: Line["sourcePoint"], targetId: number, targetPoint: Line["targetPoint"]): Line =>
  ({ sourceId, sourcePoint, targetId, targetPoint, connectType: "direct" });

describe("道", () => {
  it("向かい合うマスは、中心がずれていてもまっすぐ結ぶ", () => {
    const [road] = layoutRoads([square(1, 0, 0), square(2, 200, 40)], [line(1, "right", 2, "left")]);
    expect(road!.curve.map(([, y]) => y)).toEqual([70, 70, 70, 70]);
    expect([road!.curve[0][0], road!.curve[3][0], road!.both]).toEqual([100, 200, false]);
    expect(pointOn(road!, 0.5)).toMatchObject({ x: 150, angle: 0 }); // 矢印は進む向き
  });
  it("行きと帰りは1本の道にまとめる", () => {
    const roads = layoutRoads([square(1, 0, 0), square(2, 200, 0)], [line(1, "right", 2, "left"), line(2, "left", 1, "right")]);
    expect(roads.map((r) => r.both)).toEqual([true]);
  });
  it("なくなったマスへの道は描かない", () => {
    expect(layoutRoads([square(1, 0, 0)], [line(1, "right", 9, "left")])).toEqual([]);
  });
  it("同じ辺に多く集まっても、重ならず、辺からはみ出さない", () => {
    const targets = Array.from({ length: 8 }, (_, i) => square(i + 2, 200, 300 + i * 10));
    const starts = layoutRoads([square(1, 0, 0), ...targets], targets.map((t) => line(1, "right", t.id, "left"))).map((r) => r.curve[0][1]);
    expect(new Set(starts).size).toBe(8);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...starts)).toBeLessThanOrEqual(100);
  });
  it("短い道にも、矢印を1つは出す", () => {
    const [road] = layoutRoads([square(1, 0, 0), square(2, 110, 0)], [line(1, "right", 2, "left")]);
    expect(evenly(road!, 44)).toHaveLength(1);
  });
});

describe("T58 最初の盤面", () => {
  const { squares, lines, board } = boardConfigSchema.parse(defaultBoard);
  const roads = layoutRoads(squares, lines);
  const away = (s: Square, x: number, y: number) =>
    Math.hypot(Math.max(s.x - x, 0, x - s.x - s.width), Math.max(s.y - y, 0, y - s.y - s.height));

  it("マスどうしが重ならず、盤面に収まる", () => {
    for (const s of squares) {
      expect(s.x + s.width).toBeLessThanOrEqual(board.width);
      expect(s.y + s.height).toBeLessThanOrEqual(board.height);
      for (const o of squares) {
        if (o.id <= s.id) continue;
        expect(s.x < o.x + o.width && o.x < s.x + s.width && s.y < o.y + o.height && o.y < s.y + s.height).toBe(false);
      }
    }
  });
  it("道が、つなぐ2つ以外のマスにかからない", () => {
    for (const road of roads) {
      const touched = new Set<number>();
      for (let t = 0; t <= 1; t += 0.01) {
        const { x, y } = pointOn(road, t);
        for (const s of squares) if (away(s, x, y) < 16) touched.add(s.id);
      }
      expect([...touched].map((id) => squares.find((s) => s.id === id)!.content), JSON.stringify(road.curve)).toHaveLength(2);
    }
  });
  it("道どうしが交差しない", () => {
    const points = roads.map((r) => Array.from({ length: 101 }, (_, i) => pointOn(r, i / 100)));
    points.forEach((a, i) => points.slice(i + 1).forEach((b, j) => {
      const nearest = Math.min(...a.flatMap((p) => b.map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
      expect(nearest, `${JSON.stringify(roads[i]!.curve)} と ${JSON.stringify(roads[i + 1 + j]!.curve)}`).toBeGreaterThan(24);
    }));
  });
  it("風景はマスにも道にもかからず、開くたびに同じ", () => {
    const scenery = layoutScenery(squares, roads, board.width, board.height);
    expect(scenery.length).toBeGreaterThan(100);
    expect(layoutScenery(squares, roads, board.width, board.height)).toEqual(scenery);
    for (const item of scenery) for (const s of squares) expect(away(s, item.x, item.y)).toBeGreaterThan(10);
  });
});
