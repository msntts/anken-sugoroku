import { useEffect, useState } from "react";
import type { BoardView, GameApi, HistoryEntry, HistorySection, Piece } from "@anken/core";
import { plainText } from "../html.ts";
import { errorMessage, ErrorText, useSubmit, type Confirmation } from "./Dialog.tsx";
import { PieceCar, pieceName } from "./PieceCar.tsx";

export function PiecePanel({ api, board, piece, html, revision, onMove, onEdit, onConfirm, onClose, onCarried }: {
  api: GameApi; board: BoardView; piece: Piece; html: boolean; revision: number;
  onMove: (pieceId: string, toSquareId: number) => void;
  onEdit: () => void; onConfirm: (c: Confirmation) => void; onClose: () => void; onCarried: () => void;
}) {
  const [history, setHistory] = useState<HistorySection[] | null>(null);
  const [failed, setFailed] = useState("");
  const past = board.year !== board.latestYear;

  useEffect(() => {
    let live = true;
    api.getHistory(piece.id).then(
      (h) => { if (live) { setHistory(h); setFailed(""); } },
      (e) => { if (live) setFailed(errorMessage(e)); },
    );
    return () => { live = false; };
  }, [api, piece.id, piece.squareId, revision]);

  const carry = useSubmit(async () => { await api.carryOver(piece.id); onCarried(); });
  const remove = () => onConfirm({
    title: `「${pieceName(piece)}」を削除しますか？`,
    text: past
      ? `${board.year}年度の駒と履歴が消えます。元には戻せません。`
      : piece.carriedFrom
        ? "今の年度の駒と履歴が消えます。元には戻せません。前の年度の盤面と履歴は残ります。"
        : "駒と履歴がすべて消えます。元には戻せません。",
    action: "削除する",
    run: () => api.deletePiece(piece.id),
  });

  return (
    <aside className="panel" aria-label="選んだ駒">
      <header>
        <PieceCar piece={piece} api={api} />
        <h2>{pieceName(piece)}</h2>
        <button type="button" className="icon" aria-label="閉じる" onClick={onClose}>×</button>
      </header>
      <label className="field">
        今のマス
        <select value={piece.squareId} onChange={(e) => onMove(piece.id, Number(e.target.value))}>
          {board.config.squares.map((s) => <option key={s.id} value={s.id}>{plainText(s.content, html)}</option>)}
        </select>
      </label>
      <div className="row">
        <button type="button" onClick={onEdit}>名前と絵を変える</button>
        <button type="button" className="danger-text" onClick={remove}>削除</button>
      </div>
      {board.carryableIds.includes(piece.id) && (
        <div className="carry">
          <button type="button" className="primary" disabled={carry.busy} onClick={carry.submit}>
            {board.latestYear}年度に引き継ぐ
          </button>
          <ErrorText error={carry.error} />
        </div>
      )}
      <h3>動かした履歴</h3>
      <ErrorText error={failed} />
      {history?.map((section) => (
        <section key={section.year}>
          {history.length > 1 && <h4>{section.year}年度</h4>}
          {section.entries.length === 0
            ? <p className="muted">まだ動かしていません</p>
            : <ol className="history">
                {section.entries.map((entry) => (
                  <HistoryRow key={entry.id} entry={entry} api={api} html={html} onConfirm={onConfirm} />
                ))}
              </ol>}
        </section>
      ))}
    </aside>
  );
}

const DATE = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

function HistoryRow({ entry, api, html, onConfirm }: {
  entry: HistoryEntry; api: GameApi; html: boolean; onConfirm: (c: Confirmation) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = useSubmit(async () => { await api.editComment(entry.id, draft ?? ""); setDraft(null); });
  const date = DATE.format(new Date(entry.at));
  return (
    <li>
      <time dateTime={entry.at}>{date}</time>
      <p className="move"><span>{plainText(entry.fromName, html)}</span> → <strong>{plainText(entry.toName, html)}</strong></p>
      {draft === null ? (
        <>
          {entry.comment && <p className="comment">{entry.comment}</p>}
          <div className="row small">
            <button type="button" onClick={() => setDraft(entry.comment)}>{entry.comment ? "コメントを直す" : "コメントを書く"}</button>
            <button type="button" className="danger-text" onClick={() => onConfirm({
              title: "この履歴を削除しますか？",
              text: `${date}の履歴が消えます。元には戻せません。駒の位置は変わりません。`,
              action: "削除する",
              run: () => api.deleteHistory(entry.id),
            })}>削除</button>
          </div>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); save.submit(); }}>
          <textarea autoFocus aria-label="コメント" rows={3} maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <ErrorText error={save.error} />
          <div className="row small">
            <button type="submit" className="primary" disabled={save.busy}>保存</button>
            <button type="button" onClick={() => setDraft(null)}>やめる</button>
          </div>
        </form>
      )}
    </li>
  );
}
