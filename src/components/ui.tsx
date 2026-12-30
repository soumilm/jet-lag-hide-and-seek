import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

export function Sheet({ title, onClose, children, tone }: { title: string; onClose: () => void; children: ReactNode; tone?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-in">
        <header className={tone}>
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Close"><X /></button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </dialog>
  );
}

/** Needs a second tap within a few seconds. */
export function Confirm({ children, ask, onConfirm, className = "", disabled }: { children: ReactNode; ask: string; onConfirm: () => void; className?: string; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button disabled={disabled} className={`${className} ${armed ? "armed" : ""}`} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>
      {armed ? ask : children}
    </button>
  );
}

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => done.current(), 5000);
    return () => clearTimeout(t);
  }, [text]);
  return <div className="toast" role="status" popover="manual" ref={(el) => { el?.showPopover?.(); }}>{text}</div>;
}
