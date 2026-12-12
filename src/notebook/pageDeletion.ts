export type PageDeletionError = "nothingToDelete" | "wouldDeleteAllPages";

export interface PageDeletionPlan {
  /** Exactly the pages that will be deleted, in notebook order. */
  deletedIds: string[];
  /** All other pages, in their previous order. Their identity never changes. */
  survivorIds: string[];
  /** Page to show afterwards (never a deleted page). */
  nextSelection: string;
}

export type PageDeletionResult = { ok: true; plan: PageDeletionPlan } | { ok: false; error: PageDeletionError };

/**
 * Pure, ID-based planning. Positions are never used to choose targets: only IDs the caller names are deleted,
 * unknown IDs are ignored. A notebook keeps at least one page. If the selected page survives it stays selected;
 * otherwise selection moves to the nearest following survivor, else the nearest preceding one.
 */
export function planPageDeletion(orderedIds: readonly string[], requested: ReadonlySet<string>, selected: string | null): PageDeletionResult {
  const targets = new Set(orderedIds.filter((id) => requested.has(id)));
  if (targets.size === 0) return { ok: false, error: "nothingToDelete" };
  if (targets.size >= orderedIds.length) return { ok: false, error: "wouldDeleteAllPages" };

  const deletedIds = orderedIds.filter((id) => targets.has(id));
  const survivorIds = orderedIds.filter((id) => !targets.has(id));

  let next = survivorIds[0] as string;
  if (selected !== null && survivorIds.includes(selected)) {
    next = selected;
  } else if (selected !== null) {
    const index = orderedIds.indexOf(selected);
    if (index >= 0) {
      const after = orderedIds.slice(index).find((id) => !targets.has(id));
      const before = orderedIds.slice(0, index).reverse().find((id) => !targets.has(id));
      next = after ?? before ?? next;
    }
  }
  return { ok: true, plan: { deletedIds, survivorIds, nextSelection: next } };
}
