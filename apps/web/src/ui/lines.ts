import type { ConnectorPoint, Line, Square } from "@anken/core";

type Point = [number, number];
export interface Road {
  /** 3次ベジエ曲線の、始点、制御点2つ、終点 */
  curve: [Point, Point, Point, Point];
  /** 行きと帰りの両方がある */
  both: boolean;
}

const MARGIN = 28;
const GAP = 44;
const isVertical = (p: ConnectorPoint) => p === "top" || p === "bottom";
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
/** 辺に沿った範囲。上下の辺なら x、左右の辺なら y */
const range = (s: Square, p: ConnectorPoint): [number, number] => (isVertical(p) ? [s.x, s.x + s.width] : [s.y, s.y + s.height]);

interface End { square: Square; point: ConnectorPoint; at: number }

/**
 * 線の通り道を決める。
 * - 行きと帰りの線は、両矢印の1本にまとめる
 * - 同じ辺に集まる線は、1点に重ならないように離す。向かい合う辺は、できるだけまっすぐ結ぶ
 */
export function layoutRoads(squares: Square[], lines: Line[]): Road[] {
  const byId = new Map(squares.map((s) => [s.id, s]));
  const merged = new Map<string, { line: Line; both: boolean }>();
  for (const line of lines) {
    // マスをなくしたあとに線が残っていてもよい
    if (!byId.has(line.sourceId) || !byId.has(line.targetId)) continue;
    const from = `${line.sourceId}${line.sourcePoint}`;
    const to = `${line.targetId}${line.targetPoint}`;
    const back = merged.get(`${to}>${from}>${line.connectType}`);
    if (back) back.both = true;
    else merged.set(`${from}>${to}>${line.connectType}`, { line, both: false });
  }

  const sides = new Map<string, End[]>();
  const end = (square: Square, point: ConnectorPoint, other: Square, otherPoint: ConnectorPoint): End => {
    const [min, max] = range(square, point);
    const [otherMin, otherMax] = range(other, point);
    const low = Math.max(min, otherMin);
    const high = Math.min(max, otherMax);
    const facing = isVertical(point) === isVertical(otherPoint) && low < high;
    const at = facing ? (low + high) / 2 : clamp((otherMin + otherMax) / 2, min + MARGIN, max - MARGIN);
    const made = { square, point, at };
    const key = `${square.id}${point}`;
    sides.set(key, [...(sides.get(key) ?? []), made]);
    return made;
  };
  const ends = [...merged.values()].map(({ line, both }) => {
    const source = byId.get(line.sourceId)!;
    const target = byId.get(line.targetId)!;
    return {
      line, both,
      from: end(source, line.sourcePoint, target, line.targetPoint),
      to: end(target, line.targetPoint, source, line.sourcePoint),
    };
  });
  for (const side of sides.values()) spread(side);

  return ends.map(({ line, both, from, to }) => {
    const a = position(from);
    const b = position(to);
    return { both, curve: [a, leave(a, line.sourcePoint, b), leave(b, line.targetPoint, a), b] };
  });
}

/** 道は、マスの辺からまっすぐ出て、なめらかに曲がる */
function leave([x, y]: Point, side: ConnectorPoint, [toX, toY]: Point): Point {
  const reach = Math.max(20, Math.abs(isVertical(side) ? toY - y : toX - x) * 0.55);
  if (side === "top") return [x, y - reach];
  if (side === "bottom") return [x, y + reach];
  return [side === "left" ? x - reach : x + reach, y];
}

/** 道に沿って等間隔に並ぶ点の t。端は間隔の半分だけ空ける */
export function evenly(road: Road, spacing: number): number[] {
  const steps = 60;
  const lengths = [0];
  for (let i = 1; i <= steps; i++) {
    const [p, q] = [pointOn(road, (i - 1) / steps), pointOn(road, i / steps)];
    lengths.push(lengths[i - 1]! + Math.hypot(q.x - p.x, q.y - p.y));
  }
  const total = lengths[steps]!;
  const count = Math.max(1, Math.round(total / spacing));
  return Array.from({ length: count }, (_, i) => lengths.findIndex((n) => n >= (total * (i + 0.5)) / count) / steps);
}

/** 道の上の点と、その向き（度） */
export function pointOn({ curve: [a, b, c, d] }: Road, t: number): { x: number; y: number; angle: number } {
  const u = 1 - t;
  const at = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i];
  const slope = (i: 0 | 1) => u * u * (b[i] - a[i]) + 2 * u * t * (c[i] - b[i]) + t * t * (d[i] - c[i]);
  return { x: at(0), y: at(1), angle: (Math.atan2(slope(1), slope(0)) * 180) / Math.PI };
}

function spread(side: End[]) {
  const [min, max] = range(side[0]!.square, side[0]!.point);
  const gap = Math.min(GAP, (max - min - MARGIN * 2) / Math.max(1, side.length - 1));
  side.sort((a, b) => a.at - b.at);
  side.forEach((e, i) => { if (i > 0) e.at = Math.max(e.at, side[i - 1]!.at + gap); });
  // 端からはみ出した分だけ、後ろから押し戻す
  let limit = max - MARGIN;
  for (const e of side.toReversed()) {
    e.at = Math.min(e.at, limit);
    limit = e.at - gap;
  }
}

function position({ square: s, point, at }: End): Point {
  if (point === "top") return [at, s.y];
  if (point === "bottom") return [at, s.y + s.height];
  return [point === "left" ? s.x : s.x + s.width, at];
}
