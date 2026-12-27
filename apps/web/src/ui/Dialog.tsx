import { useEffect, useRef, useState, type ReactNode } from "react";

export function Dialog({ title, onClose, children, wide }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={wide ? "dialog wide" : "dialog"} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

export interface Confirmation { title: string; text: string; action: string; run: () => Promise<unknown> }

export function ConfirmDialog({ confirmation, onClose }: { confirmation: Confirmation; onClose: () => void }) {
  const { busy, error, submit } = useSubmit(async () => { await confirmation.run(); onClose(); });
  return (
    <Dialog title={confirmation.title} onClose={onClose}>
      <p>{confirmation.text}</p>
      <ErrorText error={error} />
      <div className="actions">
        <button type="button" onClick={onClose}>やめる</button>
        <button type="button" className="danger" disabled={busy} onClick={submit}>{confirmation.action}</button>
      </div>
    </Dialog>
  );
}

/** 二重に押せないようにし、失敗したら理由を見せる */
export function useSubmit(run: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await run();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit: () => void submit() };
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const ErrorText = ({ error }: { error: string }) => (error ? <p className="error" role="alert">{error}</p> : null);
