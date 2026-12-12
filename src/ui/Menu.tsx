import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";

export interface MenuItem {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  checked?: boolean;
  /** Draws a separator line above this item. */
  divider?: boolean;
}

/** A button that opens a small popover menu. Works with touch, Pencil and mouse. */
export function MenuButton({ items, label, children, className = "icon-btn", align = "end", buttonRef }: { items: MenuItem[]; label: string; children: ReactNode; className?: string; align?: "start" | "end"; buttonRef?: Ref<HTMLButtonElement> }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; maxH: number } | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);
  const setBtn = (el: HTMLButtonElement | null) => {
    btn.current = el;
    if (typeof buttonRef === "function") buttonRef(el);
    else if (buttonRef) (buttonRef as MutableRefObject<HTMLButtonElement | null>).current = el;
  };
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = panel.current?.offsetWidth ?? 220;
    const h = panel.current?.offsetHeight ?? 200;
    let left = align === "end" ? r.right - w : r.left;
    left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    setPos({ top, left, maxH: window.innerHeight - 16 });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (panel.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close, true); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <>
      <button ref={setBtn} className={className} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
        {children}
      </button>
      {open && createPortal(
        <div ref={panel} className="menu" role="menu" style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, maxHeight: pos?.maxH }}>
          {items.map((it, i) => (
            <div key={i}>
              {it.divider && <div className="menu-divider" />}
              <button
                role="menuitem"
                className={`menu-item${it.destructive ? " destructive" : ""}`}
                disabled={it.disabled}
                onClick={(e) => { e.stopPropagation(); setOpen(false); it.onSelect(); }}
              >
                {it.icon && <Icon name={it.icon} size={18} />}
                <span>{it.label}</span>
                {it.checked && <Icon name="check" size={16} className="menu-check" />}
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
