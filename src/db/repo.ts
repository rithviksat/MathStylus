import { db, type FolderRow, type NotebookRow, type PageRow } from "./db";
import { newId } from "../core/ids";
import { canMoveFolder, cleanedName, copyName, insertAfter, moveItems } from "../core/rules";
import { planPageDeletion, type PageDeletionResult } from "../notebook/pageDeletion";
import { PAGE_SIZES, STANDARD_INSETS, TEMPLATE_DEFAULT_SPACING, type TemplateKind } from "../notebook/templates";

/**
 * Every structural edit goes through here so the rules (ordering, cycle prevention, minimum one page,
 * ID-based deletion) live in exactly one place. Mirrors the old native LibraryService.
 */

const now = () => Date.now();
const tables = () => [db.folders, db.notebooks, db.pages, db.ink] as const;

// ───────────────────────── Folders ─────────────────────────

export async function createFolder(input: { name: string; parentId: string | null; iconName?: string; colorHex?: string }): Promise<FolderRow> {
  const row: FolderRow = {
    id: newId(),
    parentId: input.parentId,
    name: cleanedName(input.name, "Untitled Folder"),
    iconName: input.iconName ?? "folder",
    colorHex: input.colorHex ?? "#4F7CFF",
    isPinned: false,
    createdAt: now(),
    modifiedAt: now()
  };
  await db.folders.add(row);
  return row;
}

export async function updateFolder(id: string, patch: Partial<Pick<FolderRow, "name" | "iconName" | "colorHex" | "isPinned">>): Promise<void> {
  const clean = { ...patch, ...(patch.name !== undefined ? { name: cleanedName(patch.name, "Untitled Folder") } : {}), modifiedAt: now() };
  await db.folders.update(id, clean);
}

/** Returns false (and changes nothing) if the move would create a cycle. */
export async function moveFolder(id: string, newParentId: string | null): Promise<boolean> {
  const all = await db.folders.toArray();
  const parents = new Map(all.map((f) => [f.id, f.parentId]));
  if (!canMoveFolder(id, newParentId, (x) => parents.get(x) ?? null)) return false;
  await db.folders.update(id, { parentId: newParentId, modifiedAt: now() });
  return true;
}

async function collectFolderTree(rootId: string): Promise<string[]> {
  const all = await db.folders.toArray();
  const out: string[] = [];
  const walk = (id: string) => {
    out.push(id);
    all.filter((f) => f.parentId === id).forEach((f) => walk(f.id));
  };
  walk(rootId);
  return out;
}

/** Deletes the folder, all subfolders, their notebooks, pages and ink. */
export async function deleteFolder(id: string): Promise<void> {
  await db.transaction("rw", tables(), async () => {
    const folderIds = await collectFolderTree(id);
    const notebooks = await db.notebooks.where("folderId").anyOf(folderIds).toArray();
    for (const nb of notebooks) await deleteNotebookInner(nb.id);
    await db.folders.bulkDelete(folderIds);
  });
}

// ───────────────────────── Notebooks ─────────────────────────

function newPageRow(notebookId: string, orderIndex: number, template: TemplateKind): PageRow {
  const size = PAGE_SIZES.letter;
  return {
    id: newId(),
    notebookId,
    orderIndex,
    title: "",
    template,
    backgroundHex: "#FFFFFF",
    gridHex: "#C9CED8",
    spacing: TEMPLATE_DEFAULT_SPACING[template],
    width: size.width,
    height: size.height,
    margins: { ...STANDARD_INSETS },
    isBookmarked: false,
    createdAt: now(),
    modifiedAt: now()
  };
}

export async function createNotebook(input: { title: string; coverColorHex: string; coverImage?: Blob; template: TemplateKind; folderId: string | null }): Promise<NotebookRow> {
  const nb: NotebookRow = {
    id: newId(),
    folderId: input.folderId,
    title: cleanedName(input.title, "Untitled Notebook"),
    coverColorHex: input.coverColorHex,
    isPinned: false,
    createdAt: now(),
    modifiedAt: now(),
    lastOpenedAt: null,
    ...(input.coverImage ? { coverImage: input.coverImage } : {})
  };
  await db.transaction("rw", tables(), async () => {
    await db.notebooks.add(nb);
    await db.pages.add(newPageRow(nb.id, 0, input.template));
  });
  return nb;
}

export async function updateNotebook(id: string, patch: Partial<Pick<NotebookRow, "title" | "coverColorHex" | "coverImage" | "isPinned">>): Promise<void> {
  const clean = { ...patch, ...(patch.title !== undefined ? { title: cleanedName(patch.title, "Untitled Notebook") } : {}), modifiedAt: now() };
  await db.notebooks.update(id, clean);
}

export async function duplicateNotebook(id: string): Promise<NotebookRow | null> {
  return db.transaction("rw", tables(), async () => {
    const src = await db.notebooks.get(id);
    if (!src) return null;
    const sameLevel = (await db.notebooks.toArray()).filter((n) => n.folderId === src.folderId).map((n) => n.title);
    const copy: NotebookRow = { ...src, id: newId(), title: copyName(src.title, sameLevel), createdAt: now(), modifiedAt: now(), lastOpenedAt: null, isPinned: false };
    await db.notebooks.add(copy);
    const pages = await pagesOf(id);
    for (const p of pages) await clonePage(p, copy.id, p.orderIndex);
    return copy;
  });
}

export async function moveNotebook(id: string, folderId: string | null): Promise<void> {
  await db.notebooks.update(id, { folderId, modifiedAt: now() });
}

async function deleteNotebookInner(id: string): Promise<void> {
  const pageIds = (await db.pages.where("notebookId").equals(id).primaryKeys()) as string[];
  await db.ink.bulkDelete(pageIds);
  await db.pages.bulkDelete(pageIds);
  await db.notebooks.delete(id);
}

export async function deleteNotebook(id: string): Promise<void> {
  await db.transaction("rw", tables(), () => deleteNotebookInner(id));
}

export async function markOpened(id: string): Promise<void> {
  await db.notebooks.update(id, { lastOpenedAt: now() });
}

// ───────────────────────── Pages ─────────────────────────

export async function pagesOf(notebookId: string): Promise<PageRow[]> {
  const rows = await db.pages.where("notebookId").equals(notebookId).toArray();
  return rows.sort((a, b) => a.orderIndex - b.orderIndex);
}

async function applyOrder(notebookId: string, orderedIds: string[]): Promise<void> {
  const rows = await db.pages.where("notebookId").equals(notebookId).toArray();
  const byId = new Map(rows.map((r) => [r.id, r]));
  await Promise.all(
    orderedIds.map((id, index) => (byId.get(id)?.orderIndex !== index ? db.pages.update(id, { orderIndex: index }) : Promise.resolve(0)))
  );
}

async function touchNotebook(id: string): Promise<void> {
  await db.notebooks.update(id, { modifiedAt: now() });
}

async function clonePage(src: PageRow, notebookId: string, orderIndex: number): Promise<PageRow> {
  const copy: PageRow = { ...src, id: newId(), notebookId, orderIndex, margins: { ...src.margins }, createdAt: now(), modifiedAt: now(), isBookmarked: false };
  await db.pages.add(copy);
  const ink = await db.ink.get(src.id);
  if (ink) await db.ink.put({ ...ink, pageId: copy.id, updatedAt: now() });
  return copy;
}

export interface AddPageOptions {
  /** Paper for the new page. Defaults to "lined" (callers pass the user's default template). */
  template?: TemplateKind;
  /** Copy the PAPER (never the handwriting) of this page instead of using a fresh default page. */
  likePageId?: string;
}

/**
 * Inserts a NEW BLANK page after `afterId` (or at the end) with default paper: white, Letter, standard margins.
 * It never copies another page's paper unless `likePageId` is given, and never copies handwriting.
 */
export async function addPage(notebookId: string, afterId: string | null, opts: AddPageOptions = {}): Promise<PageRow> {
  return db.transaction("rw", tables(), async () => {
    const ordered = await pagesOf(notebookId);
    const after = afterId ? ordered.find((p) => p.id === afterId) : undefined;
    const page = newPageRow(notebookId, ordered.length, opts.template ?? "lined");
    const like = opts.likePageId ? await db.pages.get(opts.likePageId) : undefined;
    if (like) {
      Object.assign(page, {
        template: like.template, backgroundHex: like.backgroundHex, gridHex: like.gridHex, spacing: like.spacing,
        width: like.width, height: like.height, margins: { ...like.margins }
      });
    }
    await db.pages.add(page);
    const index = after ? ordered.findIndex((p) => p.id === after.id) : null;
    await applyOrder(notebookId, insertAfter(page.id, ordered.map((p) => p.id), index));
    await touchNotebook(notebookId);
    return (await db.pages.get(page.id)) as PageRow;
  });
}

export async function duplicatePage(pageId: string): Promise<PageRow | null> {
  return db.transaction("rw", tables(), async () => {
    const src = await db.pages.get(pageId);
    if (!src) return null;
    const ordered = await pagesOf(src.notebookId);
    const copy = await clonePage(src, src.notebookId, ordered.length);
    await applyOrder(src.notebookId, insertAfter(copy.id, ordered.map((p) => p.id), ordered.findIndex((p) => p.id === pageId)));
    await touchNotebook(src.notebookId);
    return (await db.pages.get(copy.id)) as PageRow;
  });
}

/**
 * Deletes exactly the pages whose IDs are given, never by position. Rejected (nothing deleted) if it would
 * remove every page. Survivors keep their identity and ink; only orderIndex is renumbered 0...n-1.
 */
export async function deletePages(notebookId: string, ids: ReadonlySet<string>, selected: string | null): Promise<PageDeletionResult> {
  return db.transaction("rw", tables(), async () => {
    const ordered = await pagesOf(notebookId);
    const result = planPageDeletion(ordered.map((p) => p.id), ids, selected);
    if (!result.ok) return result;
    await db.ink.bulkDelete(result.plan.deletedIds);
    await db.pages.bulkDelete(result.plan.deletedIds);
    await applyOrder(notebookId, result.plan.survivorIds);
    await touchNotebook(notebookId);
    return result;
  });
}

export async function reorderPages(notebookId: string, from: number[], destination: number): Promise<void> {
  await db.transaction("rw", tables(), async () => {
    const ordered = await pagesOf(notebookId);
    await applyOrder(notebookId, moveItems(ordered.map((p) => p.id), from, destination));
    await touchNotebook(notebookId);
  });
}

/** Moves pages to the end of another notebook. The source always keeps at least one page. */
export async function movePagesToNotebook(pageIds: ReadonlySet<string>, sourceId: string, destId: string): Promise<number> {
  if (sourceId === destId) return 0;
  return db.transaction("rw", tables(), async () => {
    const source = await pagesOf(sourceId);
    let moving = source.filter((p) => pageIds.has(p.id));
    if (moving.length >= source.length) moving = moving.slice(0, source.length - 1);
    if (moving.length === 0) return 0;
    const movingIds = new Set(moving.map((p) => p.id));
    const dest = await pagesOf(destId);
    await Promise.all(moving.map((p) => db.pages.update(p.id, { notebookId: destId })));
    await applyOrder(destId, [...dest.map((p) => p.id), ...moving.map((p) => p.id)]);
    await applyOrder(sourceId, source.filter((p) => !movingIds.has(p.id)).map((p) => p.id));
    await Promise.all([touchNotebook(sourceId), touchNotebook(destId)]);
    return moving.length;
  });
}

/** Paper-only edit. Never touches ink. */
export async function updatePagePaper(
  pageId: string,
  patch: Partial<Pick<PageRow, "template" | "backgroundHex" | "gridHex" | "spacing" | "width" | "height" | "margins" | "title" | "isBookmarked">>
): Promise<void> {
  await db.transaction("rw", tables(), async () => {
    const page = await db.pages.get(pageId);
    if (!page) return;
    await db.pages.update(pageId, { ...patch, modifiedAt: now() });
    await touchNotebook(page.notebookId);
  });
}

export async function applyPaperToAllPages(sourcePageId: string): Promise<void> {
  await db.transaction("rw", tables(), async () => {
    const src = await db.pages.get(sourcePageId);
    if (!src) return;
    const paper = { template: src.template, backgroundHex: src.backgroundHex, gridHex: src.gridHex, spacing: src.spacing, width: src.width, height: src.height, margins: { ...src.margins } };
    const others = (await pagesOf(src.notebookId)).filter((p) => p.id !== sourcePageId);
    await Promise.all(others.map((p) => db.pages.update(p.id, { ...paper, modifiedAt: now() })));
    await touchNotebook(src.notebookId);
  });
}

// ───────────────────────── Ink storage ─────────────────────────

export async function saveInk(pageId: string, data: string): Promise<void> {
  // Ignore writes for pages that no longer exist (e.g. deleted while a save was pending).
  await db.transaction("rw", [db.pages, db.ink, db.notebooks], async () => {
    const page = await db.pages.get(pageId);
    if (!page) return;
    await db.ink.put({ pageId, data, updatedAt: now() });
    await db.pages.update(pageId, { modifiedAt: now() });
    await touchNotebook(page.notebookId);
  });
}

export async function loadInk(pageId: string): Promise<string | null> {
  return (await db.ink.get(pageId))?.data ?? null;
}
