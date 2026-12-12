import { db, type FolderRow, type InkRow, type NotebookRow, type PageRow, type SettingRow } from "./db";

/** Whole-library backup as one JSON file (covers inlined as data URLs). Restores on any device. */
export interface BackupFile {
  app: "MathStylus";
  version: 1;
  exportedAt: number;
  folders: FolderRow[];
  notebooks: (Omit<NotebookRow, "coverImage"> & { coverImage?: { type: string; dataUrl: string } })[];
  pages: PageRow[];
  ink: InkRow[];
  settings: SettingRow[];
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob();
}

export async function exportBackup(): Promise<BackupFile> {
  const [folders, notebooks, pages, ink, settings] = await Promise.all([db.folders.toArray(), db.notebooks.toArray(), db.pages.toArray(), db.ink.toArray(), db.settings.toArray()]);
  const nbs: BackupFile["notebooks"] = [];
  for (const { coverImage, ...rest } of notebooks) {
    nbs.push(coverImage ? { ...rest, coverImage: { type: coverImage.type, dataUrl: await blobToDataUrl(coverImage) } } : rest);
  }
  return { app: "MathStylus", version: 1, exportedAt: Date.now(), folders, notebooks: nbs, pages, ink, settings };
}

export type BackupCheck = { ok: true; file: BackupFile } | { ok: false; reason: string };

export function parseBackup(text: string): BackupCheck {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { ok: false, reason: "That file isn’t a valid backup (not JSON)." }; }
  const f = data as Partial<BackupFile> | null;
  if (!f || f.app !== "MathStylus") return { ok: false, reason: "That file isn’t a MathStylus backup." };
  if (f.version !== 1) return { ok: false, reason: "This backup was made by a newer version of MathStylus." };
  for (const k of ["folders", "notebooks", "pages", "ink", "settings"] as const) {
    if (!Array.isArray(f[k])) return { ok: false, reason: `Backup is missing “${k}”.` };
  }
  const pageIds = new Set(f.pages!.map((p) => p.id));
  const nbIds = new Set(f.notebooks!.map((n) => n.id));
  if (f.pages!.some((p) => !nbIds.has(p.notebookId))) return { ok: false, reason: "Backup is inconsistent (a page has no notebook)." };
  if (f.ink!.some((i) => !pageIds.has(i.pageId))) return { ok: false, reason: "Backup is inconsistent (ink without a page)." };
  return { ok: true, file: f as BackupFile };
}

/** Replaces the whole library with the backup, atomically: on any error nothing changes. */
export async function restoreBackup(file: BackupFile): Promise<void> {
  const notebooks: NotebookRow[] = [];
  for (const { coverImage, ...rest } of file.notebooks) {
    notebooks.push(coverImage ? { ...rest, coverImage: await dataUrlToBlob(coverImage.dataUrl) } : rest);
  }
  await db.transaction("rw", [db.folders, db.notebooks, db.pages, db.ink, db.settings], async () => {
    await Promise.all([db.folders.clear(), db.notebooks.clear(), db.pages.clear(), db.ink.clear(), db.settings.clear()]);
    await db.folders.bulkAdd(file.folders);
    await db.notebooks.bulkAdd(notebooks);
    await db.pages.bulkAdd(file.pages);
    await db.ink.bulkAdd(file.ink);
    await db.settings.bulkAdd(file.settings);
  });
}

/** Saves a file: share sheet on iPad (→ Files), plain download elsewhere. */
export async function saveBlob(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: filename }); return; } catch (e) { if ((e as DOMException).name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
