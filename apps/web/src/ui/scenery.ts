import type { Square } from "@anken/core";
import { pointOn, type Road } from "./lines.ts";

export type SceneryKind = "mountain" | "pond" | "house" | "pine" | "tree" | "bush" | "flower";
export interface SceneryItem { kind: SceneryKind; x: number; y: number; scale: number }

/** 盤面の外側にも、この幅だけ風景を続ける */
export const SCENERY_MARGIN = 900;

/** 置く順に、種類、置こうとする回数、ほかの物と空ける半径 */
const PLAN: [SceneryKind, number, number][] = [
  ["mountain", 60, 95], ["pond", 40, 85], ["house", 90, 42], ["pine", 420, 26], ["tree", 420, 28], ["bush", 260, 20], ["flower", 500, 13],
];

/**
 * マスと道を避けて、木や山を置く。設定でマスを動かしても、風景のほうがよける。
 * 同じ盤面なら、いつ誰が開いても同じ風景になる
 */
export function layoutScenery(squares: Square[], roads: Road[], width: number, height: number): SceneryItem[] {
  let seed = 20260401;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const road = roads.flatMap((r) => Array.from({ length: 41 }, (_, i) => pointOn(r, i / 40)));
  const items: (SceneryItem & { radius: number })[] = [];
  for (const [kind, tries, size] of PLAN) {
    for (let i = 0; i < tries; i++) {
      const scale = 0.8 + random() * 0.45;
      const radius = size * scale;
      const x = -SCENERY_MARGIN + random() * (width + SCENERY_MARGIN * 2);
      const y = -SCENERY_MARGIN + random() * (height + SCENERY_MARGIN * 2);
      const free = squares.every((s) => {
        const dx = Math.max(s.x - x, 0, x - s.x - s.width);
        const dy = Math.max(s.y - 45 - y, 0, y - s.y - s.height - 14); // 上は旗、下はマスの厚みの分
        return Math.hypot(dx, dy) > radius + 6;
      }) && road.every((p) => Math.hypot(p.x - x, p.y - y) > radius + 20)
        && items.every((o) => Math.hypot(o.x - x, o.y - y) > (radius + o.radius) * 0.85);
      if (free) items.push({ kind, x, y, scale, radius });
    }
  }
  return items.sort((a, b) => a.y - b.y).map(({ radius: _, ...item }) => item); // 手前の物を上に描く
}
