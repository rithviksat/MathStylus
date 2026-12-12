import { useLiveQuery } from "dexie-react-hooks";
import { db, type FolderRow, type NotebookRow, type PageRow } from "./db";

export function useFolders(): FolderRow[] | undefined {
  return useLiveQuery(() => db.folders.toArray(), []);
}

export function useNotebooks(): NotebookRow[] | undefined {
  return useLiveQuery(() => db.notebooks.toArray(), []);
}

/** notebookId -> number of pages. */
export function usePageCounts(): Map<string, number> | undefined {
  return useLiveQuery(async () => {
    const counts = new Map<string, number>();
    await db.pages.each((p) => counts.set(p.notebookId, (counts.get(p.notebookId) ?? 0) + 1));
    return counts;
  }, []);
}

/** All pages (rows only; ink is stored separately) for search and bookmarks. */
export function useAllPages(): PageRow[] | undefined {
  return useLiveQuery(() => db.pages.toArray(), []);
}

export function usePages(notebookId: string): PageRow[] | undefined {
  return useLiveQuery(async () => (await db.pages.where("notebookId").equals(notebookId).toArray()).sort((a, b) => a.orderIndex - b.orderIndex), [notebookId]);
}
