import { db, type ObjectRow } from "../db/db";
import * as repo from "../db/repo";
import type { InkStore } from "../ink/store";

/**
 * Every user-visible change to text boxes / images goes through here so it is saved AND recorded in the same
 * undo history as handwriting (one Undo button reverses ink and objects in the order they happened).
 */

export async function createObject(store: InkStore, input: repo.NewObject): Promise<ObjectRow> {
  const row = await repo.addObject(input);
  store.pushCommand({
    pageIds: [row.pageId],
    undo: () => repo.deleteObjects([row.id]),
    redo: () => repo.putObject(row)
  });
  return row;
}

/** Changes an object. `before` must be its state before the edit (so Undo can restore it exactly). */
export async function changeObject(store: InkStore, before: ObjectRow, patch: Partial<Omit<ObjectRow, "id" | "pageId" | "createdAt">>): Promise<ObjectRow> {
  const after: ObjectRow = { ...before, ...patch };
  await repo.putObject(after);
  store.pushCommand({
    pageIds: [before.pageId],
    undo: () => repo.putObject(before),
    redo: () => repo.putObject(after)
  });
  return after;
}

export async function removeObjects(store: InkStore, ids: readonly string[]): Promise<void> {
  const rows = (await db.objects.bulkGet([...ids])).filter((r): r is ObjectRow => !!r);
  if (rows.length === 0) return;
  await repo.deleteObjects(rows.map((r) => r.id));
  store.pushCommand({
    pageIds: [...new Set(rows.map((r) => r.pageId))],
    undo: async () => { for (const r of rows) await repo.putObject(r); },
    redo: () => repo.deleteObjects(rows.map((r) => r.id))
  });
}

export async function duplicateWithUndo(store: InkStore, id: string): Promise<ObjectRow | null> {
  const copy = await repo.duplicateObject(id);
  if (!copy) return null;
  store.pushCommand({
    pageIds: [copy.pageId],
    undo: () => repo.deleteObjects([copy.id]),
    redo: () => repo.putObject(copy)
  });
  return copy;
}
