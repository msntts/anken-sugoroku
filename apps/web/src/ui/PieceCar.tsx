import type { GameApi, Piece } from "@anken/core";

const COLORS = ["#d9573f", "#3f7fb5", "#8a5aa8", "#d98b2b", "#3c9176", "#c2527f", "#5a6fc0"];
const color = (id: string) => COLORS[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];

/** 製品の絵と技術の絵を載せた車。引き継いでも同じ色になるよう、色は案件名と絵から決める */
export function PieceCar({ piece, api }: { piece: Piece; api: GameApi }) {
  const paint = color(piece.name + piece.projectImageId + piece.skillImageId);
  return (
    <span className="car">
      <span className="load">
        <img src={api.imageUrl(piece.projectImageId)} alt="" draggable={false} />
        <img src={api.imageUrl(piece.skillImageId)} alt="" draggable={false} />
      </span>
      <svg viewBox="0 0 92 24" aria-hidden="true">
        <path d="M2 2h66v-2h11q3 0 5 4l5 6q2 1 2 4v4q0 2-2 2H4q-2 0-2-2z" fill={paint} />
        <path d="M72 3h7l5 6H72z" fill="#e8f1f2" />
        <g fill="#2a2620"><circle cx="19" cy="18" r="6" /><circle cx="73" cy="18" r="6" /></g>
        <g fill="#cfc8bb"><circle cx="19" cy="18" r="2.4" /><circle cx="73" cy="18" r="2.4" /></g>
      </svg>
    </span>
  );
}

export const pieceName = (piece: Piece) => piece.name || "（案件名なし）";
