import { memo, useMemo } from "react";
import type { Line, Square } from "@anken/core";
import { evenly, layoutRoads, pointOn, type Road } from "./lines.ts";
import { layoutScenery, SCENERY_MARGIN as M, type SceneryKind } from "./scenery.ts";

/** 盤面の地面、風景、道。道は目安で、駒の動きは制限しない */
export const Landscape = memo(function Landscape({ squares, lines, width, height }: {
  squares: Square[]; lines: Line[]; width: number; height: number;
}) {
  const roads = useMemo(() => layoutRoads(squares, lines), [squares, lines]);
  const scenery = useMemo(() => layoutScenery(squares, roads, width, height), [squares, roads, width, height]);
  const paths = roads.map(({ curve: [a, b, c, d] }) => `M${a}C${b} ${c} ${d}`);
  return (
    <svg className="landscape" style={{ left: -M, top: -M }} width={width + M * 2} height={height + M * 2}
      viewBox={`${-M} ${-M} ${width + M * 2} ${height + M * 2}`} aria-hidden="true">
      <defs>
        <pattern id="meadow" width="420" height="360" patternUnits="userSpaceOnUse">
          <rect width="420" height="360" fill="#a8d08a" />
          <g fill="#9cc77d"><ellipse cx="95" cy="80" rx="90" ry="42" /><ellipse cx="310" cy="235" rx="105" ry="50" /></g>
          <g fill="#b5d998"><ellipse cx="300" cy="70" rx="62" ry="26" /><ellipse cx="90" cy="265" rx="70" ry="30" /></g>
          <path d="M40 160l4-10l4 10M200 40l4-10l4 10M225 180l4-10l4 10M370 140l4-10l4 10M180 320l4-10l4 10" fill="none" stroke="#7fb062" strokeWidth="3" strokeLinecap="round" />
        </pattern>
        {Object.entries(DRAWINGS).map(([kind, drawing]) => <g key={kind} id={`scenery-${kind}`}>{drawing}</g>)}
      </defs>
      <rect x={-M} y={-M} width={width + M * 2} height={height + M * 2} fill="url(#meadow)" />
      <g fill="none" strokeLinecap="round">
        <g stroke="#7fa862" strokeWidth="34" transform="translate(0 5)">{paths.map((d, i) => <path key={i} d={d} />)}</g>
        <g stroke="#fff8e6" strokeWidth="32">{paths.map((d, i) => <path key={i} d={d} />)}</g>
        <g stroke="#6d7480" strokeWidth="24">{paths.map((d, i) => <path key={i} d={d} />)}</g>
        {roads.map((road, i) => road.both
          ? <path key={i} d={paths[i]} stroke="#ffe08a" strokeWidth="3" strokeDasharray="11 11" strokeLinecap="butt" />
          : <OneWay key={i} road={road} />)}
      </g>
      {scenery.map(({ kind, x, y, scale }, i) => (
        <use key={i} href={`#scenery-${kind}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(2)})`} />
      ))}
      {squares.map((s) => {
        const name = s.content.replace(/<[^>]*>/g, "").trim();
        const kind = /^(start|スタート)$/i.test(name) ? "start" : /^(goal|ゴール)$/i.test(name) ? "goal" : null;
        return kind && <Flag key={s.id} x={s.x + s.width - 34} y={s.y} goal={kind === "goal"} />;
      })}
    </svg>
  );
});

/** START と GOAL のマスの上に立つ旗 */
function Flag({ x, y, goal }: { x: number; y: number; goal: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 8V-42" stroke="#7a5a3a" strokeWidth="5" strokeLinecap="round" />
      <path d="M2-42H-46V-14H2z" fill={goal ? "#fff" : "#ff9d2e"} stroke="#fff" strokeWidth="2" />
      {goal && <path d="M-46-42h12v14h-12zM-22-42h12v14h-12zM-34-28h12v14h-12zM-10-28H2v14h-12z" fill="#2a2620" />}
    </g>
  );
}

/** 片道の道には、進む向きの矢印を描く */
function OneWay({ road }: { road: Road }) {
  return evenly(road, 44).map((t, i) => {
    const { x, y, angle } = pointOn(road, t);
    return <path key={i} d="M-4-6L4 0L-4 6" stroke="#fff" strokeWidth="4" strokeLinejoin="round" transform={`translate(${x} ${y}) rotate(${angle})`} />;
  });
}

const shade = (rx: number, y: number) => <ellipse cx="4" cy={y} rx={rx} ry={rx * 0.3} fill="#3f6b35" opacity=".28" />;
const DRAWINGS: Record<SceneryKind, React.ReactNode> = {
  mountain: <>
    {shade(100, 62)}
    <path d="M-95 62L-38-34q8-12 16 0L48 62z" fill="#7d9a86" /><path d="M-30-40q-4 0-8 6L-62 6l18-6 14 10 14-10 16 8L-22-34q-4-6-8-6z" fill="#fff" />
    <path d="M-28 62L30-66q8-14 16 0L98 62z" fill="#5f8270" /><path d="M38-75q-4 0-8 9L6-12l18-8 14 12 14-12 16 8L46-66q-4-9-8-9z" fill="#fff" />
  </>,
  pond: <>
    <path d="M-80 5C-84-34-30-48 8-40S86-26 80 8 30 46-14 42-76 40-80 5z" fill="#e9dca8" />
    <path d="M-69 4C-72-27-26-39 7-32S74-20 69 7 26 37-12 34-66 32-69 4z" fill="#69bfe0" />
    <path d="M-38-6h26M-2 12h32M22-12h18" stroke="#d9f3fb" strokeWidth="4" strokeLinecap="round" />
  </>,
  house: <>
    {shade(36, 28)}
    <path d="M-26-4h52v32h-52z" fill="#fff6e2" /><path d="M-36-2L0-34L36-2z" fill="#e2694f" stroke="#e2694f" strokeWidth="5" strokeLinejoin="round" />
    <path d="M-7 10H7v18H-7z" fill="#8a5a3c" /><path d="M12 6h9v9h-9zM-21 6h9v9h-9z" fill="#7cc4de" />
  </>,
  pine: <>
    {shade(19, 24)}
    <path d="M-4 12h8v13h-8z" fill="#8a6240" /><path d="M0-14L20 16H-20z" fill="#3a8157" /><path d="M0-32L16-2H-16z" fill="#479667" />
  </>,
  tree: <>
    {shade(21, 25)}
    <path d="M-4 6h8v20h-8z" fill="#8a6240" /><circle cy="-8" r="22" fill="#5aa353" /><circle cx="-6" cy="-14" r="10" fill="#78bd6c" />
  </>,
  bush: <>
    {shade(20, 11)}
    <g fill="#69ad5d"><circle cx="-10" cy="4" r="9" /><circle cx="10" cy="4" r="9" /><circle cy="-2" r="12" /></g>
    <g fill="#f4776b"><circle cx="-6" cy="-3" r="2.6" /><circle cx="6" cy="1" r="2.6" /></g>
  </>,
  flower: <>
    <g fill="#fff"><circle cx="-7" cy="-3" r="3" /><circle cx="-1" cy="-3" r="3" /><circle cx="-4" cy="-6" r="3" /><circle cx="-4" cy="0" r="3" /></g>
    <g fill="#ffd34f"><circle cx="-4" cy="-3" r="2.2" /><circle cx="8" cy="5" r="3.4" /></g>
  </>,
};
