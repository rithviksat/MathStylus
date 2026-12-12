import type { PagePatch, Stroke } from "./types";

/** Applies a patch: removes `removed` strokes by id, then inserts `added` at their (after-change) indices. */
export function applyPatch(strokes: readonly Stroke[], patch: PagePatch): Stroke[] {
  const gone = new Set(patch.removed.map((r) => r.stroke.id));
  const out = strokes.filter((s) => !gone.has(s.id));
  const adds = [...patch.added].sort((a, b) => a.index - b.index);
  for (const a of adds) out.splice(Math.max(0, Math.min(out.length, a.index)), 0, a.stroke);
  return out;
}

export function invertPatch(patch: PagePatch): PagePatch {
  return { pageId: patch.pageId, removed: patch.added.map((a) => ({ index: a.index, stroke: a.stroke })), added: patch.removed.map((r) => ({ index: r.index, stroke: r.stroke })) };
}

export function addStrokes(pageId: string, current: readonly Stroke[], strokes: readonly Stroke[]): PagePatch {
  return { pageId, removed: [], added: strokes.map((stroke, i) => ({ index: current.length + i, stroke })) };
}

export function removeStrokes(pageId: string, current: readonly Stroke[], ids: ReadonlySet<string>): PagePatch {
  const removed: PagePatch["removed"] = [];
  current.forEach((stroke, index) => { if (ids.has(stroke.id)) removed.push({ index, stroke }); });
  return { pageId, removed, added: [] };
}

/** Replaces strokes (by id) with new strokes, keeping each at its original z-position. `replacements` maps old id -> new strokes. */
export function replaceStrokes(pageId: string, current: readonly Stroke[], replacements: ReadonlyMap<string, readonly Stroke[]>): PagePatch {
  const removed: PagePatch["removed"] = [];
  const added: PagePatch["added"] = [];
  const kept: Stroke[] = [];
  current.forEach((stroke, index) => {
    const rep = replacements.get(stroke.id);
    if (rep) {
      removed.push({ index, stroke });
      for (const r of rep) { added.push({ index: kept.length, stroke: r }); kept.push(r); }
    } else {
      kept.push(stroke);
    }
  });
  return { pageId, removed, added };
}

export function isEmptyPatch(p: PagePatch): boolean {
  return p.removed.length === 0 && p.added.length === 0;
}
