/** True if `folder` may be moved under `newParent` (null = top level). Blocks self/descendant moves; cycle-safe. */
export function canMoveFolder(folder: string, newParent: string | null, parentOf: (id: string) => string | null | undefined): boolean {
  if (newParent === null) return true;
  let current: string | null | undefined = newParent;
  let steps = 0;
  while (current != null) {
    if (current === folder) return false;
    current = parentOf(current);
    if (++steps > 10_000) return false; // corrupted cycle guard
  }
  return true;
}

/** List-reorder semantics: `destination` is an offset in the ORIGINAL array (same as native onMove). */
export function moveItems<T>(items: readonly T[], from: readonly number[], destination: number): T[] {
  const valid = [...new Set(from)].filter((i) => i >= 0 && i < items.length).sort((a, b) => a - b);
  const moving = valid.map((i) => items[i] as T);
  const result = items.filter((_, i) => !valid.includes(i));
  const removedBefore = valid.filter((i) => i < destination).length;
  const index = Math.max(0, Math.min(result.length, destination - removedBefore));
  result.splice(index, 0, ...moving);
  return result;
}

/** Inserts `item` after `index` (null/undefined/out of range = append). */
export function insertAfter<T>(item: T, items: readonly T[], index: number | null | undefined): T[] {
  const result = [...items];
  if (index != null && index >= 0 && index < result.length) result.splice(index + 1, 0, item);
  else result.push(item);
  return result;
}

/** "Notes" -> "Notes copy" -> "Notes copy 2" ... */
export function copyName(base: string, existing: readonly string[]): string {
  const taken = new Set(existing);
  const first = `${base} copy`;
  if (!taken.has(first)) return first;
  let n = 2;
  while (taken.has(`${base} copy ${n}`)) n++;
  return `${base} copy ${n}`;
}

export function cleanedName(raw: string, fallback: string): string {
  const t = raw.trim();
  return t === "" ? fallback : t;
}
