import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useUI } from "./ui";

/** Modal sheet: bottom-anchored on narrow screens, centered card on wide ones. */
export function SheetFrame({ title, onClose, onDone, doneLabel = "Done", doneDisabled, children, wide }: {
  title: string; onClose: () => void; onDone?: () => void; doneLabel?: string; doneDisabled?: boolean; children: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return createPortal(
    <div className="backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`sheet${wide ? " sheet-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-header">
          <button className="btn btn-ghost" onClick={onClose}>{onDone ? "Cancel" : "Close"}</button>
          <h2>{title}</h2>
          {onDone ? <button className="btn btn-primary" disabled={doneDisabled} onClick={onDone}>{doneLabel}</button> : <span style={{ width: 64 }} />}
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}

/** Global confirmation dialog. The action is captured when asked, so it cannot drift. */
export function ConfirmDialog() {
  const confirm = useUI((s) => s.confirm);
  const dismiss = useUI((s) => s.dismissConfirm);
  if (!confirm) return null;
  return createPortal(
    <div className="backdrop center" onPointerDown={(e) => { if (e.target === e.currentTarget) dismiss(); }}>
      <div className="alert" role="alertdialog" aria-modal="true" aria-label={confirm.title}>
        <h3>{confirm.title}</h3>
        <p>{confirm.message}</p>
        <div className="alert-actions">
          <button className="btn btn-ghost" onClick={dismiss}>Cancel</button>
          <button
            className={`btn ${confirm.destructive ? "btn-danger" : "btn-primary"}`}
            autoFocus
            onClick={() => { const run = confirm.onConfirm; dismiss(); void run(); }}
          >
            {confirm.confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function Toast() {
  const toast = useUI((s) => s.toast);
  if (!toast) return null;
  return createPortal(
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.action && <button className="toast-action" onClick={() => { const run = toast.action!.run; useUI.setState({ toast: null }); run(); }}>{toast.action.label}</button>}
    </div>,
    document.body
  );
}
