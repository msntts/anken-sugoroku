import { useState } from "react";
import type { BoardView, GameApi } from "@anken/core";
import { plainText } from "../html.ts";
import type { Settings } from "../settings.ts";
import { Dialog, ErrorText, useSubmit } from "./Dialog.tsx";
import { PieceCar, pieceName } from "./PieceCar.tsx";

export function NextYearDialog({ api, board, html, onClose, onStarted }: {
  api: GameApi; board: BoardView; html: boolean; onClose: () => void; onStarted: () => void;
}) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const next = board.latestYear + 1;
  const { busy, error, submit } = useSubmit(async () => {
    // 選んだあとに、ほかの人が消した駒は除く
    const pieceIds = board.pieces.filter((p) => ids.has(p.id)).map((p) => p.id);
    await api.startNextYear({ currentYear: board.latestYear, pieceIds });
    onStarted();
  });
  const toggle = (id: string) => {
    const copy = new Set(ids);
    if (!copy.delete(id)) copy.add(id);
    setIds(copy);
  };
  const names = new Map(board.config.squares.map((s) => [s.id, plainText(s.content, html)]));
  return (
    <Dialog wide title={`${next}年度を始める`} onClose={onClose}>
      <p>{next}年度の盤面に引き継ぐ駒を選んでください。{board.latestYear}年度の盤面と履歴はそのまま残ります。選び忘れた駒は、あとからでも引き継げます。</p>
      {board.pieces.length === 0 ? <p className="muted">引き継ぐ駒はありません。</p> : (
        <ul className="choices">
          {board.pieces.map((p) => (
            <li key={p.id}>
              <label>
                <input type="checkbox" checked={ids.has(p.id)} onChange={() => toggle(p.id)} />
                <PieceCar piece={p} api={api} />
                <span><strong>{pieceName(p)}</strong><small>{names.get(p.squareId)}</small></span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <ErrorText error={error} />
      <div className="actions">
        <span className="muted">切り替えると、元には戻せません</span>
        <button type="button" onClick={onClose}>やめる</button>
        <button type="button" className="primary" disabled={busy} onClick={submit}>
          {ids.size}個を引き継いで始める
        </button>
      </div>
    </Dialog>
  );
}

export function SettingsDialog({ settings, onChange, onClose }: {
  settings: Settings; onChange: (part: Partial<Settings>) => void; onClose: () => void;
}) {
  return (
    <Dialog title="表示の設定" onClose={onClose}>
      <p className="muted">このブラウザだけの設定です。</p>
      <fieldset className="options">
        <legend>文字の大きさ</legend>
        {([[12, "小"], [14, "中"], [16, "大"]] as const).map(([size, label]) => (
          <label key={size}>
            <input type="radio" name="font" checked={settings.fontSize === size} onChange={() => onChange({ fontSize: size })} />{label}
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={settings.animation} onChange={(e) => onChange({ animation: e.target.checked })} />
        駒が動くときにアニメーションする
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.html} onChange={(e) => onChange({ html: e.target.checked })} />
        マスの文字で、太字や改行の HTML タグを使う
      </label>
      <div className="actions"><button type="button" className="primary" onClick={onClose}>閉じる</button></div>
    </Dialog>
  );
}
