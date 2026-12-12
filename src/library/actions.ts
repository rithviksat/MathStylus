import { db, type FolderRow, type NotebookRow } from "../db/db";
import * as repo from "../db/repo";
import { useUI } from "../ui/ui";

export async function folderTreeNotebookCount(folderId: string): Promise<number> {
  const folders = await db.folders.toArray();
  const ids = new Set<string>([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) { ids.add(f.id); grew = true; }
  }
  return (await db.notebooks.toArray()).filter((n) => n.folderId !== null && ids.has(n.folderId)).length;
}

export async function askDeleteFolder(folder: FolderRow): Promise<void> {
  const count = await folderTreeNotebookCount(folder.id);
  const id = folder.id; // captured by value
  useUI.getState().ask({
    title: `Delete “${folder.name}”?`,
    message: count === 0 ? "This folder is empty." : `This also permanently deletes ${count} notebook${count === 1 ? "" : "s"} inside it. This cannot be undone.`,
    confirmLabel: "Delete",
    destructive: true,
    onConfirm: () => repo.deleteFolder(id)
  });
}

export async function askDeleteNotebook(nb: NotebookRow): Promise<void> {
  const pages = await db.pages.where("notebookId").equals(nb.id).count();
  const id = nb.id;
  useUI.getState().ask({
    title: `Delete “${nb.title}”?`,
    message: `This permanently deletes the notebook and its ${pages} page${pages === 1 ? "" : "s"}. This cannot be undone.`,
    confirmLabel: "Delete",
    destructive: true,
    onConfirm: () => repo.deleteNotebook(id)
  });
}
