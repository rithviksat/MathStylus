export type SortOption = "name" | "created" | "modified";

export const SORT_LABELS: Record<SortOption, string> = {
  name: "Name",
  created: "Date Created",
  modified: "Last Modified"
};

export interface SortAccessors<T> {
  name: (t: T) => string;
  created: (t: T) => number;
  modified: (t: T) => number;
  pinned: (t: T) => boolean;
}

/** Names ascend (natural order, "Ch 2" < "Ch 10"); dates descend (newest first); pinned first; stable. */
export function sortItems<T>(items: readonly T[], by: SortOption, acc: SortAccessors<T>, pinnedFirst = true): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((l, r) => {
      const a = l.item, b = r.item;
      if (pinnedFirst && acc.pinned(a) !== acc.pinned(b)) return acc.pinned(a) ? -1 : 1;
      if (by === "name") {
        const c = acc.name(a).localeCompare(acc.name(b), undefined, { numeric: true, sensitivity: "base" });
        if (c !== 0) return c;
      } else if (by === "created") {
        if (acc.created(a) !== acc.created(b)) return acc.created(b) - acc.created(a);
      } else if (acc.modified(a) !== acc.modified(b)) {
        return acc.modified(b) - acc.modified(a);
      }
      return l.index - r.index;
    })
    .map((x) => x.item);
}
