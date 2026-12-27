import { Children, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
} from "@dnd-kit/core";
import type { BoardView, GameApi, Piece, Square } from "@anken/core";
import { plainText, safeHtml } from "../html.ts";
import type { Settings } from "../settings.ts";
import { Landscape } from "./Landscape.tsx";
import { PieceCar, pieceName } from "./PieceCar.tsx";

interface Props {
  api: GameApi;
  board: BoardView;
  settings: Settings;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMove: (pieceId: string, toSquareId: number) => void;
}

export function Board({ api, board, settings, selectedId, onSelect, onMove }: Props) {
  const { config, pieces } = board;
  const viewport = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  /** pad は、盤面の外側に見せる風景の幅（盤面の座標） */
  const [{ scale, padX, padY }, setView] = useState({ scale: 1, padX: 0, padY: 0 });
  const [dragging, setDragging] = useState<string | null>(null);
  const dropped = useRef<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  useLayoutEffect(() => {
    const element = viewport.current!;
    const measure = () => {
      // 端数を切り捨てないと、1px 足りずにスクロールバーが出る
      const box = element.getBoundingClientRect();
      const [w, h] = [Math.floor(box.width), Math.floor(box.height)];
      const fit = Math.min(w / config.board.width, h / config.board.height, 1.4);
      const scale = settings.fit ? Math.max(fit, 0.45) : 1;
      const pad = (view: number, size: number) => Math.max(0, Math.floor(view - size * scale) / 2 / scale);
      setView({ scale, padX: pad(w, config.board.width), padY: pad(h, config.board.height) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [settings.fit, config.board.width, config.board.height]);

  useMoveAnimation(surface, board, settings.animation, dropped);

  // 縮めて全体を見せるときも、文字は小さくなりすぎないようにする
  const fontSize = settings.fontSize * Math.min(1.7, Math.max(1, 1 / scale));
  const active = pieces.find((p) => p.id === dragging);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={(e) => setDragging(String(e.active.id))}
      onDragCancel={() => setDragging(null)}
      onDragEnd={(e) => {
        setDragging(null);
        if (!e.over) return;
        dropped.current = String(e.active.id);
        onMove(String(e.active.id), Number(e.over.id));
      }}
    >
      <div className="viewport" ref={viewport}>
        <div className="surface-size" style={{ width: (config.board.width + padX * 2) * scale, height: (config.board.height + padY * 2) * scale }}>
          <div className="surface" ref={surface}
            style={{ width: config.board.width, height: config.board.height, left: padX * scale, top: padY * scale, transform: `scale(${scale})`, fontSize }}>
            <Landscape squares={config.squares} lines={config.lines} width={config.board.width} height={config.board.height} />
            {config.squares.map((square) => (
              <SquareView key={square.id} square={square} html={settings.html} dragging={dragging !== null}>
                {pieces.filter((p) => p.squareId === square.id).map((p) => (
                  <PieceView key={p.id} piece={p} api={api} selected={p.id === selectedId} onSelect={onSelect} />
                ))}
              </SquareView>
            ))}
          </div>
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {active && <div style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}><PieceCar piece={active} api={api} /></div>}
      </DragOverlay>
    </DndContext>
  );
}

const CAR_MAX = 104;
const CAR_MIN = 26;
/** 駒の場所として残す高さ */
const PIECES_MIN = 56;
/** マスの中に全部の駒が見える、いちばん大きい車の幅 */
function fitCar(width: number, height: number, count: number): number {
  for (let w = CAR_MAX; w > CAR_MIN; w -= 2) {
    const columns = Math.floor((width + 4) / (w + 8));
    const rows = Math.floor((height + 4) / (w * 0.65 + 8));
    if (columns * rows >= count) return w;
  }
  return CAR_MIN;
}

function SquareView({ square, html, dragging, children }: {
  square: Square; html: boolean; dragging: boolean; children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: square.id });
  const box = useRef<HTMLDivElement>(null);
  const count = Children.count(children);
  const [carWidth, setCarWidth] = useState(CAR_MAX);
  // 文字の量や大きさで空きが変わるので、描いたあとの大きさで決める
  useLayoutEffect(() => {
    // 長い名前で駒の場所がなくなるときだけ、見出しを小さくする
    const heading = box.current!.previousElementSibling as HTMLElement;
    heading.style.fontSize = "";
    for (let size = 0.95; size >= 0.65 && box.current!.clientHeight < PIECES_MIN; size -= 0.05) heading.style.fontSize = `${size}em`;
    setCarWidth(fitCar(box.current!.clientWidth - 12, box.current!.clientHeight - 10, count));
  });
  const safe = useMemo(() => (html ? safeHtml(square.content) : null), [html, square.content]);
  return (
    <section ref={setNodeRef} aria-label={plainText(square.content, html)}
      className={`square${isOver ? " over" : ""}${dragging ? " target" : ""}`}
      style={{
        left: square.x, top: square.y, width: square.width, height: square.height,
        "--square": square.backgroundColor, "--square-ink": square.color,
      } as React.CSSProperties}>
      {safe === null ? <h3>{square.content}</h3> : <h3 dangerouslySetInnerHTML={{ __html: safe }} />}
      <div className="pieces" ref={box} style={{ "--car": `${carWidth}px`, overflow: carWidth === CAR_MIN ? "auto" : "hidden" } as React.CSSProperties}>{children}</div>
    </section>
  );
}

function PieceView({ piece, api, selected, onSelect }: {
  piece: Piece; api: GameApi; selected: boolean; onSelect: (id: string) => void;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: piece.id });
  return (
    <button ref={setNodeRef} type="button" data-piece={piece.id} title={pieceName(piece)} aria-label={pieceName(piece)}
      aria-pressed={selected} className={`piece${selected ? " selected" : ""}${isDragging ? " dragging" : ""}`}
      onClick={() => onSelect(piece.id)} {...listeners}>
      <PieceCar piece={piece} api={api} />
    </button>
  );
}

/** ほかの人が動かした駒も、どこからどこへ動いたか分かるように滑らせる */
function useMoveAnimation(
  surface: React.RefObject<HTMLDivElement | null>, board: BoardView, enabled: boolean, dropped: React.RefObject<string | null>,
) {
  const before = useRef<{ year: number; at: Map<string, { square: number; x: number; y: number }> } | null>(null);
  useLayoutEffect(() => {
    const root = surface.current!;
    const origin = root.getBoundingClientRect();
    const at = new Map<string, { square: number; x: number; y: number }>();
    const motion = enabled && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const piece of board.pieces) {
      const element = root.querySelector<HTMLElement>(`[data-piece="${CSS.escape(piece.id)}"]`);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      const now = { square: piece.squareId, x: rect.x - origin.x, y: rect.y - origin.y };
      at.set(piece.id, now);
      const old = before.current?.year === board.year ? before.current.at.get(piece.id) : undefined;
      if (!motion || !old || old.square === now.square || dropped.current === piece.id) continue;
      // マスの外にはみ出すと隠れるので、写しを上に重ねて動かす
      const ghost = element.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-piece");
      ghost.inert = true;
      const s = rect.width / element.offsetWidth;
      Object.assign(ghost.style, {
        position: "fixed", left: `${rect.x}px`, top: `${rect.y}px`, margin: "0", zIndex: "20",
        width: `${element.offsetWidth}px`, transformOrigin: "top left", pointerEvents: "none",
      });
      document.body.append(ghost);
      element.style.visibility = "hidden";
      const done = () => { ghost.remove(); element.style.visibility = ""; };
      const animation = ghost.animate(
        [
          { transform: `translate(${old.x - now.x}px, ${old.y - now.y}px) scale(${s})` },
          { transform: `translate(0, 0) scale(${s})` },
        ],
        { duration: 650, easing: "cubic-bezier(.3,.8,.3,1)" },
      );
      animation.finished.then(done, done);
    }
    dropped.current = null;
    before.current = { year: board.year, at };
  }, [surface, board, enabled, dropped]);
}
