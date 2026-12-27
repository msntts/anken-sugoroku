import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardView, GameApi } from "@anken/core";
import { isDemo } from "../api/index.ts";
import { resetDemo } from "../api/demo.ts";
import { useSettings } from "../settings.ts";
import { Board } from "./Board.tsx";
import { ConfirmDialog, errorMessage, type Confirmation } from "./Dialog.tsx";
import { NextYearDialog, SettingsDialog } from "./OtherDialogs.tsx";
import { PieceDialog } from "./PieceDialog.tsx";
import { PiecePanel } from "./PiecePanel.tsx";

type Open = "add" | "edit" | "nextYear" | "settings" | null;

export function App({ api }: { api: GameApi }) {
  const [board, setBoard] = useState<BoardView | null>(null);
  /** undefined は「いちばん新しい年度」。誰かが切り替えたら、一緒に新しい年度へ移る */
  const [year, setYear] = useState<number | undefined>(undefined);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [settings, changeSettings] = useSettings();
  const request = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++request.current;
    try {
      const next = await api.getBoard(year);
      if (mine !== request.current) return; // あとから頼んだ方を優先する
      setBoard(next);
      setRevision((n) => n + 1);
    } catch (e) {
      if (mine === request.current) setNotice(errorMessage(e));
    }
  }, [api, year]);

  useEffect(() => {
    void reload();
    return api.subscribe(() => void reload());
  }, [api, reload]);

  const move = async (pieceId: string, toSquareId: number) => {
    request.current++; // 動かす前の盤面が、あとから届いて上書きしないようにする
    setBoard((b) => b && { ...b, pieces: b.pieces.map((p) => (p.id === pieceId ? { ...p, squareId: toSquareId } : p)) });
    setNotice("");
    try {
      await api.movePiece(pieceId, toSquareId);
    } catch (e) {
      setNotice(errorMessage(e));
    }
    await reload();
  };

  if (!board) {
    return (
      <main className="loading">
        {notice ? <><p role="alert">{notice}</p><button type="button" onClick={() => void reload()}>もう一度つなぐ</button></> : <p>読み込んでいます…</p>}
      </main>
    );
  }

  const selected = board.pieces.find((p) => p.id === selectedId);
  const past = board.year !== board.latestYear;
  const close = () => setOpen(null);

  return (
    <div className="app">
      <header className="bar">
        <h1>案件すごろく</h1>
        <select aria-label="年度" value={board.year} onChange={(e) => {
          const value = Number(e.target.value);
          setSelectedId(null);
          setYear(value === board.latestYear ? undefined : value);
        }}>
          {board.years.map((y) => <option key={y} value={y}>{y}年度</option>)}
        </select>
        <button type="button" className="primary" onClick={() => setOpen("add")}>駒を置く</button>
        <span className="space" />
        <button type="button" aria-pressed={settings.fit} onClick={() => changeSettings({ fit: !settings.fit })}>
          {settings.fit ? "原寸で見る" : "全体を見る"}
        </button>
        {!past && <button type="button" onClick={() => setOpen("nextYear")}>次の年度を始める</button>}
        <button type="button" onClick={() => setOpen("settings")}>表示の設定</button>
      </header>

      {isDemo && (
        <p className="strip">デモです。データはこのブラウザの中だけに保存され、ほかの人とは共有されません。
          <button type="button" className="link" onClick={() => setConfirmation({
            title: "デモを初めからやり直しますか？", text: "このブラウザに保存したデモのデータがすべて消えます。",
            action: "やり直す", run: async () => { resetDemo(); location.reload(); },
          })}>初めからやり直す</button>
        </p>
      )}
      {past && (
        <p className="strip past">{board.year}年度の盤面です。
          {board.carryableIds.length > 0 && `まだ引き継いでいない駒が${board.carryableIds.length}個あります。駒を選ぶと引き継げます。`}
        </p>
      )}
      {board.configProblem && (
        <p className="strip warn" role="alert">
          {board.year}年度の盤面の設定ファイルを読めないため、前に読めた設定で表示しています（{board.configProblem}）
        </p>
      )}
      {notice && (
        <p className="strip warn" role="alert">{notice}
          <button type="button" className="link" onClick={() => setNotice("")}>閉じる</button>
        </p>
      )}

      <main className="stage">
        <Board api={api} board={board} settings={settings} selectedId={selectedId}
          onSelect={(id) => setSelectedId(id === selectedId ? null : id)} onMove={(id, to) => void move(id, to)} />
        {selected && (
          <PiecePanel key={selected.id} api={api} board={board} piece={selected} html={settings.html} revision={revision}
            onMove={(id, to) => void move(id, to)} onEdit={() => setOpen("edit")} onConfirm={setConfirmation}
            onClose={() => setSelectedId(null)} onCarried={() => void reload()} />
        )}
        {board.pieces.length === 0 && !selected && (
          <div className="empty">
            <p>この年度には、まだ駒がありません。</p>
            <button type="button" className="primary" onClick={() => setOpen("add")}>最初の駒を置く</button>
          </div>
        )}
      </main>

      {(open === "add" || (open === "edit" && selected)) && (
        <PieceDialog api={api} year={board.year} piece={open === "edit" ? selected! : null} onClose={close}
          onAdded={(piece) => { setSelectedId(piece.id); void reload(); }} />
      )}
      {open === "nextYear" && !past && (
        <NextYearDialog api={api} board={board} html={settings.html} onClose={close}
          onStarted={() => { close(); setSelectedId(null); setYear(undefined); void reload(); }} />
      )}
      {open === "settings" && <SettingsDialog settings={settings} onChange={changeSettings} onClose={close} />}
      {confirmation && <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />}
    </div>
  );
}
