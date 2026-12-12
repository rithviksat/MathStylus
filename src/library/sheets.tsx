import { useEffect, useRef, useState } from "react";
import { db, type StoredImage } from "../db/db";
import { toStored } from "../db/image";
import { useFolders, useNotebooks } from "../db/hooks";
import * as repo from "../db/repo";
import { canMoveFolder } from "../core/rules";
import { useSettings } from "../app/settings";
import { TEMPLATE_KINDS, TEMPLATE_LABELS, type TemplateKind } from "../notebook/templates";
import { Icon } from "../ui/Icon";
import { SheetFrame } from "../ui/Sheet";
import { useUI } from "../ui/ui";
import { NotebookCover, PALETTE, downscaleImage } from "./cover";
import { FOLDER_ICONS } from "./tiles";

export function ColorSwatches({ value, onChange, palette = PALETTE }: { value: string; onChange: (hex: string) => void; palette?: string[] }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Color">
      {palette.map((hex) => (
        <button key={hex} role="radio" aria-checked={value.toLowerCase() === hex.toLowerCase()} aria-label={hex} className={`swatch${value.toLowerCase() === hex.toLowerCase() ? " on" : ""}`} style={{ background: hex }} onClick={() => onChange(hex)}>
          {value.toLowerCase() === hex.toLowerCase() && <Icon name="check" size={16} />}
        </button>
      ))}
      <label className="swatch custom" aria-label="Custom color" title="Custom color">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#3b5bdb"} onChange={(e) => onChange(e.target.value.toUpperCase())} />
      </label>
    </div>
  );
}

// ───────────────────────── Folder ─────────────────────────

export function FolderSheet({ mode, parentId, id }: { mode: "create" | "edit"; parentId?: string | null; id?: string }) {
  const close = useUI((s) => s.closeSheet);
  const folders = useFolders();
  const existing = id ? folders?.find((f) => f.id === id) : undefined;
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("folder");
  const [color, setColor] = useState(PALETTE[1]!);
  const loaded = useRef(false);
  useEffect(() => {
    if (existing && !loaded.current) { loaded.current = true; setName(existing.name); setIcon(existing.iconName); setColor(existing.colorHex); }
  }, [existing]);

  const save = async () => {
    if (mode === "create") await repo.createFolder({ name, parentId: parentId ?? null, iconName: icon, colorHex: color });
    else if (id) await repo.updateFolder(id, { name, iconName: icon, colorHex: color });
    close();
  };

  return (
    <SheetFrame title={mode === "create" ? "New Folder" : "Edit Folder"} onClose={close} onDone={save} doneLabel={mode === "create" ? "Create" : "Save"} doneDisabled={name.trim() === ""}>
      <div className="field"><label htmlFor="fname">Name</label><input id="fname" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Folder name" onKeyDown={(e) => e.key === "Enter" && name.trim() && void save()} /></div>
      <div className="field"><label>Color</label><ColorSwatches value={color} onChange={setColor} /></div>
      <div className="field"><label>Icon</label>
        <div className="icon-grid">
          {FOLDER_ICONS.map((n) => (
            <button key={n} aria-label={n} aria-pressed={icon === n} className={`icon-choice${icon === n ? " on" : ""}`} style={icon === n ? { background: color, color: "#fff" } : { color }} onClick={() => setIcon(n)}><Icon name={n} size={22} /></button>
          ))}
        </div>
      </div>
    </SheetFrame>
  );
}

// ───────────────────────── Notebook ─────────────────────────

export function NotebookSheet({ mode, folderId, id }: { mode: "create" | "edit"; folderId?: string | null; id?: string }) {
  const close = useUI((s) => s.closeSheet);
  const notebooks = useNotebooks();
  const defaultTemplate = useSettings((s) => s.defaultTemplate);
  const existing = id ? notebooks?.find((n) => n.id === id) : undefined;
  const [title, setTitle] = useState("");
  const [color, setColor] = useState(PALETTE[0]!);
  const [image, setImage] = useState<Blob | StoredImage | undefined>(undefined);
  const [template, setTemplate] = useState<TemplateKind>(defaultTemplate);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    if (existing && !loaded.current) { loaded.current = true; setTitle(existing.title); setColor(existing.coverColorHex); setImage(existing.coverImage); }
  }, [existing]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try { setImage(await toStored(await downscaleImage(file))); } catch { useUI.getState().showToast("Couldn’t read that image"); } finally { setBusy(false); }
  };

  const save = async () => {
    if (mode === "create") await repo.createNotebook({ title, coverColorHex: color, template, folderId: folderId ?? null, ...(image ? { coverImage: image } : {}) });
    else if (id) {
      await repo.updateNotebook(id, { title, coverColorHex: color });
      if (image) await repo.updateNotebook(id, { coverImage: image });
      else await db.notebooks.where("id").equals(id).modify((n) => { delete n.coverImage; });
    }
    close();
  };

  return (
    <SheetFrame title={mode === "create" ? "New Notebook" : "Edit Notebook"} onClose={close} onDone={save} doneLabel={mode === "create" ? "Create" : "Save"} doneDisabled={title.trim() === "" || busy} wide>
      <div className="notebook-sheet">
        <div className="preview"><div style={{ width: 150 }}><NotebookCover title={title || "Untitled"} color={color} {...(image ? { image } : {})} /></div></div>
        <div className="fields">
          <div className="field"><label htmlFor="ntitle">Title</label><input id="ntitle" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Notebook title" onKeyDown={(e) => e.key === "Enter" && title.trim() && !busy && void save()} /></div>
          <div className="field"><label>Cover color</label><ColorSwatches value={color} onChange={setColor} /></div>
          <div className="field"><label>Cover image</label>
            <div className="row-actions">
              <label className="btn btn-secondary"><Icon name="image" size={18} />{image ? "Change image…" : "Choose image…"}<input type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} /></label>
              {image && <button className="btn btn-ghost" onClick={() => setImage(undefined)}>Remove</button>}
            </div>
          </div>
          {mode === "create" && (
            <div className="field"><label htmlFor="ntemplate">First page paper</label>
              <select id="ntemplate" value={template} onChange={(e) => setTemplate(e.target.value as TemplateKind)}>
                {TEMPLATE_KINDS.map((k) => <option key={k} value={k}>{TEMPLATE_LABELS[k]}</option>)}
              </select>
            </div>
          )}
        </div>
      </div>
    </SheetFrame>
  );
}

// ───────────────────────── Move ─────────────────────────

export function MoveSheet({ target, id }: { target: "folder" | "notebook"; id: string }) {
  const close = useUI((s) => s.closeSheet);
  const folders = useFolders() ?? [];
  const parentOf = (x: string) => folders.find((f) => f.id === x)?.parentId ?? null;
  const list: { folder: (typeof folders)[number]; level: number }[] = [];
  const walk = (parent: string | null, level: number) => {
    folders.filter((f) => f.parentId === parent).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).forEach((f) => { list.push({ folder: f, level }); walk(f.id, level + 1); });
  };
  walk(null, 1);
  const allowed = (dest: string | null) => (target === "folder" ? canMoveFolder(id, dest, parentOf) : true);
  const apply = async (dest: string | null) => {
    if (target === "folder") { if (!(await repo.moveFolder(id, dest))) { useUI.getState().showToast("A folder can’t be moved into itself or its own subfolders"); return; } }
    else await repo.moveNotebook(id, dest);
    close();
  };
  return (
    <SheetFrame title="Move To" onClose={close}>
      <div className="list">
        <button className="row" onClick={() => void apply(null)}><Icon name="library" size={20} />Library (top level)</button>
        {list.map(({ folder, level }) => (
          <button key={folder.id} className="row" disabled={!allowed(folder.id)} style={{ paddingLeft: 16 + level * 20 }} onClick={() => void apply(folder.id)}>
            <Icon name="folder" size={20} />{folder.name}
          </button>
        ))}
      </div>
    </SheetFrame>
  );
}
