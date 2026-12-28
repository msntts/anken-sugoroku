import { useEffect, useId, useState } from "react";
import type { GameApi, ImageInfo, ImageKind, Piece } from "@anken/core";
import { Dialog, errorMessage, ErrorText, useSubmit } from "./Dialog.tsx";

export function PieceDialog({ api, year, piece, onClose, onAdded }: {
  api: GameApi; year: number; piece: Piece | null; onClose: () => void; onAdded: (piece: Piece) => void;
}) {
  const [name, setName] = useState(piece?.name ?? "");
  const [projectImageId, setProject] = useState(piece?.projectImageId ?? "");
  const [skillImageId, setSkill] = useState(piece?.skillImageId ?? "");
  const { busy, error, submit } = useSubmit(async () => {
    const input = { name, projectImageId, skillImageId };
    if (piece) await api.updatePiece(piece.id, input);
    else onAdded(await api.addPiece(year, input));
    onClose();
  });
  return (
    <Dialog wide title={piece ? "名前と絵を変える" : "新しい駒を置く"} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="field">
          案件名（32文字まで）
          <input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} placeholder="空のままでも置けます" />
        </label>
        <ImagePicker api={api} year={year} kind="project" label="製品の絵" value={projectImageId} onChange={setProject} />
        <ImagePicker api={api} year={year} kind="skill" label="技術の絵" value={skillImageId} onChange={setSkill} />
        <ErrorText error={error} />
        <div className="actions">
          <button type="button" onClick={onClose}>やめる</button>
          <button type="submit" className="primary" disabled={busy || !projectImageId || !skillImageId}>
            {piece ? "変更する" : "駒を置く"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ImagePicker({ api, year, kind, label, value, onChange }: {
  api: GameApi; year: number; kind: ImageKind; label: string; value: string; onChange: (id: string) => void;
}) {
  const [images, setImages] = useState<ImageInfo[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const group = useId();

  useEffect(() => {
    let live = true;
    api.listImages(kind).then((l) => { if (live) setImages(l); }, (e) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [api, kind]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const image = await api.registerImage(year, kind, file.name, new Uint8Array(await file.arrayBuffer()));
      setImages(await api.listImages(kind));
      onChange(image.id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="picker">
      <legend>{label}</legend>
      <div className="images">
        {images?.map((image) => (
          <label key={image.id} title={image.name}>
            <input type="radio" name={group} checked={value === image.id} onChange={() => onChange(image.id)} />
            <img src={api.imageUrl(image.id)} alt={image.name} />
          </label>
        ))}
        <label className="upload">
          <input type="file" accept="image/png,image/jpeg" disabled={busy}
            onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
          <span>{busy ? "登録中…" : "＋ 絵を登録"}</span>
        </label>
      </div>
      <p className="muted">PNG か JPG、5MBまで。同じファイル名で登録すると、{year}年度の盤面の駒の絵も入れ替わります。ほかの年度は変わりません。</p>
      <ErrorText error={error} />
    </fieldset>
  );
}
