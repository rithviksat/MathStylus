import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type PageRow } from "../db/db";
import { usePages } from "../db/hooks";
import * as repo from "../db/repo";
import { navigate } from "../app/route";
import { useSettings } from "../app/settings";
import { InkStore } from "../ink/store";
import { NotebookViewport, type DebugEvent, type SelectionInfo } from "../ink/viewport";
import { PALM_LABELS, type PalmMode } from "../ink/palm";
import { TOOL_META, toolTitle, useToolUi } from "../ink/toolUi";
import { useTool, INK_COLORS } from "../ink/toolState";
import { Icon } from "../ui/Icon";
import { MenuButton } from "../ui/Menu";
import { useUI } from "../ui/ui";
import { DiagnosticsHud } from "./DiagnosticsHud";
import { toStored } from "../db/image";
import { prepareImage } from "../library/cover";
import { ObjectBar } from "./ObjectBar";
import { createObject } from "./objectOps";
import { useObjects } from "./objectsUi";
import { PageView } from "./PageView";
import { RulerOverlay } from "./RulerOverlay";
import { useRuler } from "../ink/ruler";
import { PagesSidebar, type SidebarActions } from "./PagesSidebar";
import { ToolPalette } from "./ToolPalette";
import { TEMPLATE_KINDS, TEMPLATE_LABELS } from "./templates";
import type { PageFrame } from "./verticalLayout";

const POS_KEY = (id: string) => `mathstylus.position.${id}`;

export function NotebookScreen({ id }: { id: string }) {
  const notebook = useLiveQuery(() => db.notebooks.get(id), [id]);
  const pages = usePages(id);
  const store = useMemo(() => new InkStore(), [id]);
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const ctrl = useRef<NotebookViewport | null>(null);
  const pending = useRef<string | null>(null);
  const [mounted, setMounted] = useState<{ frames: PageFrame[]; range: [number, number] }>({ frames: [], range: [0, 0] });
  const [quality, setQuality] = useState(1);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const currentRef = useRef<string | null>(null);
  currentRef.current = currentId;
  const [sel, setSel] = useState<SelectionInfo | null>(null);
  const [sidebar, setSidebar] = useState(() => window.innerWidth >= 980);
  const [hist, setHist] = useState({ undo: false, redo: false });
  const [colorOpen, setColorOpen] = useState(false);
  const tool = useTool((s) => s.tool);
  const fingerDraws = useSettings((s) => s.fingerDraws);
  const setSettings = useSettings((s) => s.set);
  const palmMode = useSettings((s) => s.palmRejection);
  const showDiag = useSettings((s) => s.showDiagnostics);
  const [dbg, setDbg] = useState<DebugEvent[]>([]);
  const eraserMode = useTool((s) => s.eraserMode);
  const adding = useRef(false);
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const openSheet = useUI((s) => s.openSheet);

  const list = pages ?? [];
  const pageIndex = Math.max(0, list.findIndex((p) => p.id === currentId));
  const pagesKey = list.map((p) => `${p.id}:${p.width}x${p.height}`).join("|");

  // The viewport only exists in the DOM once the notebook has loaded, so (re)create the controller then.
  const ready = notebook != null && pages !== undefined;

  // ── viewport lifecycle ──
  useEffect(() => {
    const h = host.current, w = world.current, o = overlay.current;
    if (!ready || !h || !w || !o) return;
    const vp = new NotebookViewport({
      host: h, world: w, overlay: o, store,
      getTool: () => useTool.getState(),
      getFingerDraws: () => useSettings.getState().fingerDraws,
      getPalmMode: () => useSettings.getState().palmRejection,
      getScribble: () => useSettings.getState().scribble,
      getRuler: () => { const r = useRuler.getState(); return r.visible ? r.state : null; },
      getHoldToSnap: () => useSettings.getState().holdToSnap,
      getStabilization: () => useSettings.getState().stabilization,
      onDebug: (d) => { if (useSettings.getState().showDiagnostics) setDbg((prev) => [d, ...prev].slice(0, 12)); },
      callbacks: {
        onVisible: (layout, range) => setMounted({ frames: layout.frames, range }),
        onCurrentPage: (pid) => { setCurrentId(pid); try { localStorage.setItem(POS_KEY(id), pid); } catch { /* private mode */ } },
        onSelection: (info) => { setSel(info); if (!info) setColorOpen(false); },
        onScribbleErased: (count) => useUI.getState().showToast(`Erased ${count} stroke${count === 1 ? "" : "s"}`, { label: "Undo", run: () => { store.undo(); ctrl.current?.clearSelection(); } }),
        onPlaceText: (pageId, x, y) => {
          const ts = useTool.getState().textStyle;
          void createObject(store, { pageId, kind: "text", x: Math.max(0, x - 8), y: Math.max(0, y - ts.fontSize * 0.7), w: 260, h: Math.round(ts.fontSize * 1.6), text: { text: "", ...ts } })
            .then((row) => useObjects.getState().edit(row.id));
        },
        onTapEmpty: () => useObjects.getState().clear(),
        onScribbleMissed: () => useUI.getState().showToast("That scribble didn’t touch any writing, so it was kept as ink"),
        onShapeSnapped: (kind) => useUI.getState().showToast(`Snapped to ${kind}`, { label: "Undo", run: () => { store.undo(); ctrl.current?.clearSelection(); } }),
        onSettled: (zoom) => setQuality(zoom < 1.3 ? 1 : zoom < 2.2 ? 2 : zoom < 3.2 ? 3 : 4)
      }
    });
    ctrl.current = vp;
    const ro = new ResizeObserver(() => vp.setViewSize(h.clientWidth, h.clientHeight));
    ro.observe(h);
    vp.setViewSize(h.clientWidth, h.clientHeight);
    const off = store.subscribeHistory(() => setHist({ undo: store.canUndo, redo: store.canRedo }));
    const flush = () => void store.flush();
    const vis = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", vis);
    void repo.markOpened(id);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", vis);
      off(); ro.disconnect(); vp.destroy(); ctrl.current = null;
      void store.flush();
    };
  }, [store, id, ready]);

  // Feed page sizes/order to the viewport; restore last position once.
  const restored = useRef(false);
  useEffect(() => {
    const vp = ctrl.current;
    if (!vp || list.length === 0) return;
    vp.setPages(list.map((p) => ({ id: p.id, width: p.width, height: p.height })));
    if (!restored.current) {
      restored.current = true;
      let saved: string | null = null;
      try { saved = localStorage.getItem(POS_KEY(id)); } catch { /* ignore */ }
      if (saved && list.some((p) => p.id === saved)) vp.scrollToPage(saved, false);
    }
    if (pending.current) { vp.scrollToPage(pending.current, true); pending.current = null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagesKey, ready]);

  // Tool changes drop any lasso selection and any selected text box / picture.
  useEffect(() => {
    if (tool !== "lasso") ctrl.current?.clearSelection();
    if (tool !== "select" && tool !== "text") useObjects.getState().clear();
  }, [tool]);

  /** Places a picture (shrunk to at most 1600 px) in the middle of the page you are looking at, ready to move or resize. */
  const insertImage = async (file: File) => {
    const target = list.find((p) => p.id === currentRef.current) ?? list[0];
    if (!target) return;
    try {
      const img = await prepareImage(file, 1600);
      const w = Math.min(target.width * 0.5, Math.max(img.width, 160)), h = (w * img.height) / img.width;
      const row = await createObject(store, { pageId: target.id, kind: "image", x: (target.width - w) / 2, y: Math.max(36, (target.height - h) / 3), w, h, image: { data: await toStored(img.blob), naturalW: img.width, naturalH: img.height } });
      useTool.getState().setTool("select");
      useObjects.getState().select(row.id);
    } catch (err) {
      console.error("Picture insert failed:", (err as Error)?.name, (err as Error)?.message);
      useUI.getState().showToast("Couldn’t read that picture");
    }
  };

  const undo = useCallback(() => { store.undo(); ctrl.current?.clearSelection(); }, [store]);
  const redo = useCallback(() => { store.redo(); ctrl.current?.clearSelection(); }, [store]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      else if (mod && e.key.toLowerCase() === "c") ctrl.current?.copySelection();
      else if (mod && e.key.toLowerCase() === "x") ctrl.current?.cutSelection();
      else if (mod && e.key.toLowerCase() === "v") ctrl.current?.pasteClipboard();
      else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); ctrl.current?.duplicateSelection(); }
      else if (e.key === "Delete" || e.key === "Backspace") ctrl.current?.deleteSelection();
      else if (e.key === "Escape") ctrl.current?.clearSelection();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [undo, redo]);

  // ── page actions ──
  /** Adds a fresh BLANK page (default paper). `likePageId` deliberately copies another page's paper. Guards against double-fire. */
  const addPage = async (afterId: string | null, opts: { template?: (typeof TEMPLATE_KINDS)[number]; likePageId?: string } = {}) => {
    if (adding.current) return;
    adding.current = true;
    try {
      const p = await repo.addPage(id, afterId, { template: opts.template ?? useSettings.getState().defaultTemplate, ...(opts.likePageId ? { likePageId: opts.likePageId } : {}) });
      pending.current = p.id;
    } finally {
      setTimeout(() => { adding.current = false; }, 300);
    }
  };

  const requestDelete = (ids: string[]) => {
    const idSet = new Set(ids);
    const positions = list.flatMap((p, i) => (idSet.has(p.id) ? [i + 1] : []));
    if (positions.length === 0) return;
    if (idSet.size >= list.length) { useUI.getState().showToast("A notebook needs at least one page. Add another page first."); return; }
    const viewing = currentRef.current;
    const only = positions.length === 1;
    useUI.getState().ask({
      title: only ? `Delete Page ${positions[0]}?` : `Delete ${positions.length} Pages?`,
      message: only
        ? `Page ${positions[0]} and everything written on it will be permanently deleted. Your other pages are not affected.`
        : `Pages ${positions.join(", ")} and everything written on them will be permanently deleted.`,
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: async () => {
        // `idSet` and `viewing` were captured when the dialog was created.
        const res = await repo.deletePages(id, idSet, viewing);
        if (!res.ok) {
          useUI.getState().showToast(res.error === "wouldDeleteAllPages" ? "A notebook needs at least one page." : "Nothing to delete.");
          return;
        }
        res.plan.deletedIds.forEach((d) => store.forget(d));
        ctrl.current?.clearSelection();
        if (viewing && res.plan.deletedIds.includes(viewing)) pending.current = res.plan.nextSelection;
      }
    });
  };

  const actions: SidebarActions = {
    select: (pid) => { setCurrentId(pid); ctrl.current?.scrollToPage(pid); if (window.innerWidth < 980) setSidebar(false); },
    rename: (p: PageRow) => openSheet({ kind: "renamePage", pageId: p.id }),
    duplicate: (pid) => void repo.duplicatePage(pid),
    insertAfter: (pid) => void addPage(pid),
    addAtEnd: () => void addPage(list[list.length - 1]?.id ?? null),
    bookmark: (p) => void repo.updatePagePaper(p.id, { isBookmarked: !p.isBookmarked }),
    paper: (pid) => openSheet({ kind: "pagePaper", pageId: pid }),
    moveToNotebook: (ids) => openSheet({ kind: "movePages", notebookId: id, pageIds: ids }),
    remove: requestDelete,
    move: (pid, dir) => {
      const from = list.findIndex((p) => p.id === pid);
      const dest = dir === "up" ? from - 1 : dir === "down" ? from + 2 : dir === "top" ? 0 : list.length;
      void repo.reorderPages(id, [from], dest);
    }
  };

  const current = list[pageIndex];
  const mountedPages = mounted.frames.slice(mounted.range[0], mounted.range[1]).flatMap((f) => { const p = list.find((x) => x.id === f.id); return p ? [{ page: p, frame: f }] : []; });
  const bar = sel && host.current ? { left: Math.max(8, Math.min(host.current.clientWidth - 8, sel.x + sel.w / 2)), top: Math.max(8, sel.y - 58) } : null;

  if (notebook === undefined || pages === undefined) return <div className="nb-screen"><div className="nb-loading">Opening…</div></div>;
  if (notebook === null || notebook === undefined) return null;

  return (
    <div className="nb-screen">
      <header className="nb-bar">
        <div className="nb-bar-group">
          <button className="icon-btn" aria-label="Back to library" onClick={async () => { await store.flush(); navigate({ name: "library", folderId: notebook.folderId }); }}><Icon name="chevronLeft" size={24} /></button>
          <button className={`icon-btn${sidebar ? " on" : ""}`} aria-label="Toggle pages sidebar" aria-pressed={sidebar} onClick={() => setSidebar((s) => !s)}><Icon name="sidebar" size={22} /></button>
        </div>
        <div className="nb-title">
          <strong>{notebook.title}</strong>
          <span>Page {pageIndex + 1} of {list.length}</span>
        </div>
        <button className="tool-pill" aria-label={`Current tool: ${toolTitle(tool, eraserMode)}. Tap for options`} onClick={() => useToolUi.getState().toggleSpecs()}>
          <Icon name={TOOL_META[tool].icon} size={18} />
          <span>{toolTitle(tool, eraserMode)}</span>
        </button>
        <div className="nb-bar-group">
          <button className="icon-btn" aria-label="Undo" disabled={!hist.undo} onClick={undo}><Icon name="undo" size={22} /></button>
          <button className="icon-btn" aria-label="Redo" disabled={!hist.redo} onClick={redo}><Icon name="redo" size={22} /></button>
          <span className="bar-sep" />
          <button className="icon-btn" aria-label="Add blank page" title="Add a blank page after this one" onClick={() => void addPage(current?.id ?? null)}><Icon name="plus" size={22} /></button>
          <MenuButton label="More page options" className="icon-btn small" items={[
            { label: "Blank page at end", icon: "plus", onSelect: () => void addPage(list[list.length - 1]?.id ?? null) },
            { label: "New page like this one (copy paper)", icon: "duplicate", onSelect: () => current && void addPage(current.id, { likePageId: current.id }) },
            ...TEMPLATE_KINDS.map((k, i) => ({ label: `New ${TEMPLATE_LABELS[k]} page`, icon: "paper" as const, divider: i === 0, onSelect: () => void addPage(current?.id ?? null, { template: k }) }))
          ]}><Icon name="chevronDown" size={16} /></MenuButton>
          <button className={`icon-btn${current?.isBookmarked ? " on" : ""}`} aria-label="Bookmark page" aria-pressed={!!current?.isBookmarked} onClick={() => current && void repo.updatePagePaper(current.id, { isBookmarked: !current.isBookmarked })}><Icon name="bookmark" fill={!!current?.isBookmarked} size={22} /></button>
          <button className="icon-btn" aria-label="Paper settings" onClick={() => current && openSheet({ kind: "pagePaper", pageId: current.id })}><Icon name="paper" size={22} /></button>
          <MenuButton label="More" items={[
            { label: "Reset Zoom", icon: "search", onSelect: () => ctrl.current?.resetZoom() },
            { label: "Draw with Finger", icon: "hand", checked: fingerDraws, onSelect: () => setSettings({ fingerDraws: !fingerDraws }) },
            ...(["off", "standard", "strict"] as PalmMode[]).map((m, i) => ({ label: `Palm rejection: ${PALM_LABELS[m].name}`, icon: "hand" as const, checked: palmMode === m, divider: i === 0, onSelect: () => setSettings({ palmRejection: m }) })),
            { label: "Input diagnostics", icon: "search", checked: showDiag, onSelect: () => { setSettings({ showDiagnostics: !showDiag }); setDbg([]); } },
            { label: `Delete Page ${pageIndex + 1}…`, icon: "trash", destructive: true, divider: true, disabled: list.length <= 1, onSelect: () => current && requestDelete([current.id]) }
          ]}><Icon name="more" size={22} /></MenuButton>
        </div>
      </header>

      <div className="nb-body">
        {sidebar && <>
          <PagesSidebar pages={list} currentId={currentId} actions={actions} />
          <div className="sidebar-scrim" onPointerDown={() => setSidebar(false)} />
        </>}
        <div className="viewport-wrap">
          <div ref={host} className={`viewport tool-${tool}`}>
            <div ref={world} className="world">
              {mountedPages.map(({ page, frame }) => <PageView key={page.id} page={page} frame={frame} store={store} quality={quality} dpr={dpr} tool={tool} />)}
            </div>
            <canvas ref={overlay} className="overlay" />
          </div>
          {sel && bar && (
            <div className="sel-bar" style={{ left: bar.left, top: bar.top }} role="toolbar" aria-label="Selection actions">
              <button aria-label="Cut" onClick={() => ctrl.current?.cutSelection()}><Icon name="cut" size={19} /></button>
              <button aria-label="Copy" onClick={() => ctrl.current?.copySelection()}><Icon name="copy" size={19} /></button>
              <button aria-label="Duplicate" onClick={() => ctrl.current?.duplicateSelection()}><Icon name="duplicate" size={19} /></button>
              <button aria-label="Change color" aria-pressed={colorOpen} onClick={() => setColorOpen((o) => !o)}><Icon name="palette" size={19} /></button>
              <button aria-label="Delete selection" className="danger" onClick={() => ctrl.current?.deleteSelection()}><Icon name="trash" size={19} /></button>
              {colorOpen && <div className="sel-colors">{INK_COLORS.map((c) => <button key={c} className="dot" style={{ background: c }} aria-label={`Recolor ${c}`} onClick={() => { ctrl.current?.recolorSelection(c); setColorOpen(false); }} />)}</div>}
            </div>
          )}
          {tool === "lasso" && !sel && ctrl.current?.hasClipboard() && (
            <button className="paste-chip" onClick={() => ctrl.current?.pasteClipboard()}><Icon name="paste" size={18} />Paste</button>
          )}
          <ObjectBar store={store} />
          <RulerOverlay />
          <ToolPalette onInsertImage={(f) => void insertImage(f)} />
          {showDiag && <DiagnosticsHud events={dbg} palm={PALM_LABELS[palmMode].name} />}
        </div>
      </div>
    </div>
  );
}
