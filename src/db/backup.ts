import { db, type FolderRow, type InkRow, type NotebookRow, type ObjectRow, type PageRow, type SettingRow } from "./db";
import { dataUrlToStored, storedToDataUrl } from "./image";

/** Whole-library backup as one JSON file (covers inlined as data URLs). Restores on any device. */
export interface BackupFile {
  app: "MathStylus";
  version: 1 | 2;
  exportedAt: number;
  folders: FolderRow[];
  notebooks: (Omit<NotebookRow, "coverImage"> & { coverImage?: { type: string; dataUrl: string } })[];
  pages: PageRow[];
  ink: InkRow[];
  settings: SettingRow[];
  /** Added in backup version 2. Older backups simply have no objects. */
  objects?: (Omit<ObjectRow, "image"> & { image?: { naturalW: number; naturalH: number; type: string; dataUrl: string } })[];
}

export async function exportBackup(): Promise<BackupFile> {
  const [folders, notebooks, pages, ink, settings, objects] = await Promise.all([db.folders.toArray(), db.notebooks.toArray(), db.pages.toArray(), db.ink.toArray(), db.settings.toArray(), db.objects.toArray()]);
  const nbs: BackupFile["notebooks"] = [];
  for (const { coverImage, ...rest } of notebooks) {
    nbs.push(coverImage ? { ...rest, coverImage: { type: coverImage instanceof Blob ? coverImage.type : coverImage.type, dataUrl: await storedToDataUrl(coverImage) } } : rest);
  }
  const objs: NonNullable<BackupFile["objects"]> = [];
  for (const { image, ...rest } of objects) {
    objs.push(image ? { ...rest, image: { naturalW: image.naturalW, naturalH: image.naturalH, type: image.data.type, dataUrl: await storedToDataUrl(image.data) } } : rest);
  }
  return { app: "MathStylus", version: 2, exportedAt: Date.now(), folders, notebooks: nbs, pages, ink, settings, objects: objs };
}

export type BackupCheck = { ok: true; file: BackupFile } | { ok: false; reason: string };

export function parseBackup(text: string): BackupCheck {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { ok: false, reason: "That file isn’t a valid backup (not JSON)." }; }
  const f = data as Partial<BackupFile> | null;
  if (!f || f.app !== "MathStylus") return { ok: false, reason: "That file isn’t a MathStylus backup." };
  if (f.version !== 1 && f.version !== 2) return { ok: false, reason: "This backup was made by a newer version of MathStylus." };
  for (const k of ["folders", "notebooks", "pages", "ink", "settings"] as const) {
    if (!Array.isArray(f[k])) return { ok: false, reason: `Backup is missing “${k}”.` };
  }
  if (f.objects !== undefined && !Array.isArray(f.objects)) return { ok: false, reason: "Backup has an invalid “objects” section." };
  const pageIds = new Set(f.pages!.map((p) => p.id));
  const nbIds = new Set(f.notebooks!.map((n) => n.id));
  if (f.pages!.some((p) => !nbIds.has(p.notebookId))) return { ok: false, reason: "Backup is inconsistent (a page has no notebook)." };
  if (f.ink!.some((i) => !pageIds.has(i.pageId))) return { ok: false, reason: "Backup is inconsistent (ink without a page)." };
  if ((f.objects ?? []).some((o) => !pageIds.has(o.pageId))) return { ok: false, reason: "Backup is inconsistent (an object without a page)." };
  return { ok: true, file: f as BackupFile };
}

/** Replaces the whole library with the backup, atomically: on any error nothing changes. */
export async function restoreBackup(file: BackupFile): Promise<void> {
  const notebooks: NotebookRow[] = [];
  for (const { coverImage, ...rest } of file.notebooks) {
    notebooks.push(coverImage ? { ...rest, coverImage: dataUrlToStored(coverImage.dataUrl) } : rest);
  }
  const objects: ObjectRow[] = [];
  for (const { image, ...rest } of file.objects ?? []) {
    objects.push(image ? { ...rest, image: { naturalW: image.naturalW, naturalH: image.naturalH, data: dataUrlToStored(image.dataUrl) } } : rest);
  }
  await db.transaction("rw", [db.folders, db.notebooks, db.pages, db.ink, db.settings, db.objects], async () => {
    await Promise.all([db.folders.clear(), db.notebooks.clear(), db.pages.clear(), db.ink.clear(), db.settings.clear(), db.objects.clear()]);
    await db.folders.bulkAdd(file.folders);
    await db.notebooks.bulkAdd(notebooks);
    await db.pages.bulkAdd(file.pages);
    await db.ink.bulkAdd(file.ink);
    await db.settings.bulkAdd(file.settings);
    if (objects.length) await db.objects.bulkAdd(objects);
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
