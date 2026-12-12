import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type PageRow } from "../db/db";
import { useNotebooks } from "../db/hooks";
import * as repo from "../db/repo";
import { newId } from "../core/ids";
import { SheetFrame } from "../ui/Sheet";
import { useUI } from "../ui/ui";
import { ColorSwatches } from "../library/sheets";
import { PaperSvg, paperOf } from "./PaperSvg";
import { PAGE_SIZES, TEMPLATE_DEFAULT_SPACING, TEMPLATE_KINDS, TEMPLATE_LABELS, matchPageSize, type PageSizeKey, type TemplateKind } from "./templates";

interface Preset { id: string; name: string; paper: Pick<PageRow, "template" | "backgroundHex" | "gridHex" | "spacing" | "width" | "height" | "margins"> }

const PAPER_COLORS = ["#FFFFFF", "#FFF8E1", "#F1F3F5", "#E7F5FF", "#EBFBEE", "#FFF0F6", "#1C1C1E", "#000000"];
const GRID_COLORS = ["#C9CED8", "#9AA5B8", "#74C0FC", "#B2F2BB", "#FFC9C9", "#495057"];

async function loadPresets(): Promise<Preset[]> {
  return ((await db.settings.get("pagePresets"))?.value as Preset[] | undefined) ?? [];
}

/** Paper settings for one page. Only appearance fields are touched; handwriting is never modified. */
export function PagePaperSheet({ pageId }: { pageId: string }) {
  const close = useUI((s) => s.closeSheet);
  const page = useLiveQuery(() => db.pages.get(pageId), [pageId]);
  const presets = useLiveQuery(loadPresets, []) ?? [];
  const [name, setName] = useState("");
  if (!page) return null;
  const patch = (p: Parameters<typeof repo.updatePagePaper>[1]) => void repo.updatePagePaper(pageId, p);
  const sizeKey = matchPageSize(page.width, page.height);
  const margin = (k: keyof PageRow["margins"], label: string) => (
    <label className="slider wide" key={k}><span>{label} {Math.round(page.margins[k])}</span>
      <input type="range" min={0} max={120} step={1} value={page.margins[k]} onChange={(e) => patch({ margins: { ...page.margins, [k]: Number(e.target.value) } })} aria-label={`${label} margin`} />
    </label>
  );
  const savePreset = async () => {
    const preset: Preset = { id: newId(), name: name.trim() || "My Paper", paper: { template: page.template, backgroundHex: page.backgroundHex, gridHex: page.gridHex, spacing: page.spacing, width: page.width, height: page.height, margins: { ...page.margins } } };
    await db.settings.put({ key: "pagePresets", value: [...presets, preset] });
    setName("");
  };
  return (
    <SheetFrame title="Page Paper" onClose={close} wide>
      <div className="paper-sheet">
        <div className="paper-preview"><div className="paper-preview-page" style={{ aspectRatio: `${page.width} / ${page.height}` }}><PaperSvg paper={paperOf(page)} lineScale={Math.max(1, page.width / 170)} /></div></div>
        <div className="fields">
          <div className="field"><label htmlFor="ptemplate">Template</label>
            <select id="ptemplate" value={page.template} onChange={(e) => { const k = e.target.value as TemplateKind; patch(page.spacing === TEMPLATE_DEFAULT_SPACING[page.template] ? { template: k, spacing: TEMPLATE_DEFAULT_SPACING[k] } : { template: k }); }}>
              {TEMPLATE_KINDS.map((k) => <option key={k} value={k}>{TEMPLATE_LABELS[k]}</option>)}
            </select>
            <p className="hint">Changing the template keeps everything you’ve written.</p>
          </div>
          <div className="field"><label>Paper color</label><ColorSwatches value={page.backgroundHex} onChange={(c) => patch({ backgroundHex: c })} palette={PAPER_COLORS} /></div>
          <div className="field"><label>Line / grid color</label><ColorSwatches value={page.gridHex} onChange={(c) => patch({ gridHex: c })} palette={GRID_COLORS} /></div>
          <div className="field"><label className="slider wide"><span>Line / grid spacing {Math.round(page.spacing)}</span>
            <input type="range" min={8} max={64} step={1} value={page.spacing} onChange={(e) => patch({ spacing: Number(e.target.value) })} aria-label="Spacing" /></label></div>
          <div className="field"><label htmlFor="psize">Page size</label>
            <select id="psize" value={sizeKey ?? "custom"} onChange={(e) => { const k = e.target.value as PageSizeKey; if (PAGE_SIZES[k]) patch({ width: PAGE_SIZES[k].width, height: PAGE_SIZES[k].height }); }}>
              {sizeKey === null && <option value="custom">Custom ({page.width}×{page.height})</option>}
              {(Object.keys(PAGE_SIZES) as PageSizeKey[]).map((k) => <option key={k} value={k}>{PAGE_SIZES[k].label}</option>)}
            </select>
          </div>
          <div className="field"><label>Margins</label><div className="margins">{margin("top", "Top")}{margin("left", "Left")}{margin("bottom", "Bottom")}{margin("right", "Right")}</div></div>
          <div className="field"><label>Presets</label>
            <div className="list inset">
              {presets.length === 0 && <p className="hint pad">Save your favorite paper so you can reuse it on any page.</p>}
              {presets.map((p) => (
                <div key={p.id} className="row preset">
                  <button className="row-main" onClick={() => patch(p.paper)}>{p.name}<small>{TEMPLATE_LABELS[p.paper.template]}</small></button>
                  <button className="btn btn-ghost small" onClick={() => void db.settings.put({ key: "pagePresets", value: presets.filter((x) => x.id !== p.id) })}>Delete</button>
                </div>
              ))}
            </div>
            <div className="row-actions">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Preset name" aria-label="Preset name" />
              <button className="btn btn-secondary" onClick={() => void savePreset()}>Save current paper</button>
            </div>
          </div>
          <div className="field">
            <button className="btn btn-secondary" onClick={() => { void repo.applyPaperToAllPages(pageId); useUI.getState().showToast("Applied to every page in this notebook"); }}>Apply this paper to all pages</button>
          </div>
        </div>
      </div>
    </SheetFrame>
  );
}

export function MovePagesSheet({ notebookId, pageIds }: { notebookId: string; pageIds: string[] }) {
  const close = useUI((s) => s.closeSheet);
  const notebooks = useNotebooks() ?? [];
  const others = notebooks.filter((n) => n.id !== notebookId);
  useEffect(() => { if (pageIds.length === 0) close(); }, [pageIds, close]);
  return (
    <SheetFrame title={`Move ${pageIds.length} page${pageIds.length === 1 ? "" : "s"} to…`} onClose={close}>
      {others.length === 0 ? <p className="hint pad">There are no other notebooks yet. Create one first.</p> : (
        <div className="list">
          {others.map((n) => (
            <button key={n.id} className="row" onClick={async () => {
              const moved = await repo.movePagesToNotebook(new Set(pageIds), notebookId, n.id);
              useUI.getState().showToast(moved === pageIds.length ? `Moved to “${n.title}”` : "A notebook always keeps at least one page");
              close();
            }}>{n.title}</button>
          ))}
        </div>
      )}
    </SheetFrame>
  );
}

export function RenamePageSheet({ pageId }: { pageId: string }) {
  const close = useUI((s) => s.closeSheet);
  const page = useLiveQuery(() => db.pages.get(pageId), [pageId]);
  const [title, setTitle] = useState<string | null>(null);
  if (!page) return null;
  const value = title ?? page.title;
  const save = async () => { await repo.updatePagePaper(pageId, { title: value.trim() }); close(); };
  return (
    <SheetFrame title="Rename Page" onClose={close} onDone={save} doneLabel="Save">
      <div className="field"><label htmlFor="pname">Page name</label>
        <input id="pname" autoFocus value={value} placeholder={`Page ${page.orderIndex + 1}`} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} />
        <p className="hint">Leave empty to use “Page {page.orderIndex + 1}”.</p>
      </div>
    </SheetFrame>
  );
}

/** Pick a paper type for one or more pages. Handwriting and objects are never touched. */
export function PageTypeSheet({ pageIds }: { pageIds: string[] }) {
  const close = useUI((st) => st.closeSheet);
  const pages = useLiveQuery(() => db.pages.bulkGet(pageIds), [pageIds.join(",")]) ?? [];
  const present = pages.filter((p): p is PageRow => !!p);
  const first = present[0];
  if (!first) return null;
  const currentKinds = new Set(present.map((p) => p.template));
  const current = currentKinds.size === 1 ? first.template : null;

  const choose = async (kind: TemplateKind) => {
    const previous = await repo.changePageType(pageIds, kind);
    close();
    const n = previous.length;
    useUI.getState().showToast(`${n === 1 ? "Page" : `${n} pages`} changed to ${TEMPLATE_LABELS[kind]}`, { label: "Undo", run: () => void repo.restorePageTypes(previous) });
  };

  return (
    <SheetFrame title={present.length === 1 ? "Change Page Type" : `Change Type of ${present.length} Pages`} onClose={close} wide>
      <p className="hint" style={{ marginBottom: 14 }}>Everything you have written stays exactly where it is. Only the lines or grid behind it change.</p>
      <div className="type-grid" role="radiogroup" aria-label="Page type">
        {TEMPLATE_KINDS.map((k) => (
          <button key={k} role="radio" aria-checked={current === k} className={`type-card${current === k ? " on" : ""}`} onClick={() => void choose(k)}>
            <div className="type-preview" style={{ aspectRatio: `${first.width} / ${first.height}` }}>
              <PaperSvg paper={{ ...paperOf(first), template: k, spacing: TEMPLATE_DEFAULT_SPACING[k] }} lineScale={Math.max(1, first.width / 120)} />
            </div>
            <strong>{TEMPLATE_LABELS[k]}</strong>
            {current === k && <span className="type-current">Current</span>}
          </button>
        ))}
      </div>
    </SheetFrame>
  );
}
