import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/db/db";
import * as repo from "../src/db/repo";
import { deserializeStrokes, serializeStrokes } from "../src/ink/serialize";
import { erasePartOfStroke, fractionInside, pointInPolygon, rotateScaleAbout, strokeBounds, sweepHitsStroke, transformStroke } from "../src/ink/geometry";
import { addStrokes, applyPatch, invertPatch, removeStrokes, replaceStrokes } from "../src/ink/history";
import { InkStore } from "../src/ink/store";
import { clampCamera, pinch, screenToWorld, zoomAt } from "../src/ink/camera";
import type { Stroke } from "../src/ink/types";

let n = 0;
const line = (x1: number, y1: number, x2: number, y2: number, steps = 10, id = `s${++n}`): Stroke => {
  const pts: number[] = [];
  for (let i = 0; i <= steps; i++) pts.push(x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, 0.5);
  return { id, tool: "pen", color: "#000000", width: 2, opacity: 1, pts };
};

describe("serialization", () => {
  it("round-trips strokes within 0.1 units", () => {
    const s = line(10.123, 20.456, 100.789, 50.5);
    const back = deserializeStrokes(serializeStrokes([s]));
    expect(back).toHaveLength(1);
    expect(back[0]!.id).toBe(s.id);
    expect(back[0]!.pts.length).toBe(s.pts.length);
    back[0]!.pts.forEach((v, i) => expect(Math.abs(v - s.pts[i]!)).toBeLessThanOrEqual(i % 3 === 2 ? 0.006 : 0.051));
  });
  it("drops malformed strokes but keeps good ones", () => {
    const good = line(0, 0, 10, 10);
    const raw = JSON.stringify({ v: 1, s: [{ i: "x", t: "pen", c: "#000", w: 2, o: 1, p: [1, 2] }, { i: "y", t: "laser", p: [1, 2, 3] }, JSON.parse(serializeStrokes([good])).s[0]] });
    const out = deserializeStrokes(raw);
    expect(out.map((s) => s.id)).toEqual([good.id]);
  });
  it("survives garbage input", () => {
    expect(deserializeStrokes("not json")).toEqual([]);
    expect(deserializeStrokes(null)).toEqual([]);
    expect(deserializeStrokes("{}")).toEqual([]);
  });
});

describe("geometry", () => {
  it("computes bounds including stroke width", () => {
    expect(strokeBounds(line(10, 20, 30, 40))).toEqual({ minX: 9, minY: 19, maxX: 31, maxY: 41 });
  });
  it("eraser sweep hits only strokes it touches", () => {
    const s = line(0, 50, 100, 50);
    expect(sweepHitsStroke(s, 50, 40, 50, 60, 3)).toBe(true); // crosses
    expect(sweepHitsStroke(s, 50, 40, 50, 45, 3)).toBe(false); // stops 5 away; reach is 3 + 1 = 4
    expect(sweepHitsStroke(s, 50, 40, 50, 46, 3)).toBe(true); // exactly at reach counts as a touch
    expect(sweepHitsStroke(s, 200, 50, 210, 50, 3)).toBe(false);
  });
  it("partial erase splits a stroke and keeps the remaining parts", () => {
    const s = line(0, 0, 100, 0, 100);
    const parts = erasePartOfStroke(s, 50, -5, 50, 5, 3)!;
    expect(parts).toHaveLength(2);
    expect(parts[0]!.pts[parts[0]!.pts.length - 3]!).toBeLessThan(50);
    expect(parts[1]!.pts[0]!).toBeGreaterThan(50);
    expect(parts.every((p) => p.id !== s.id)).toBe(true);
    expect(erasePartOfStroke(s, 50, 30, 50, 40, 3)).toBeNull();
    expect(erasePartOfStroke(s, -10, 0, 110, 0, 5)).toEqual([]);
  });
  it("partial erase cuts sparse strokes crossed between points", () => {
    const s: Stroke = { id: "sparse", tool: "pen", color: "#000", width: 1, opacity: 1, pts: [0, 0, 1, 40, 0, 1, 60, 0, 1, 100, 0, 1] };
    const parts = erasePartOfStroke(s, 50, -5, 50, 5, 2)!;
    expect(parts).toHaveLength(2);
  });
  it("point in polygon / fraction inside", () => {
    const square = [0, 0, 10, 0, 10, 10, 0, 10];
    expect(pointInPolygon(5, 5, square)).toBe(true);
    expect(pointInPolygon(15, 5, square)).toBe(false);
    expect(fractionInside(line(2, 5, 8, 5), square)).toBe(1);
    expect(fractionInside(line(5.25, 5, 25.25, 5, 20), square)).toBeCloseTo(5 / 21, 5);
  });
  it("transforms strokes (rotate 90deg about a point)", () => {
    const s = line(10, 0, 20, 0, 1);
    const t = transformStroke(s, rotateScaleAbout(0, 0, Math.PI / 2, 1));
    expect(t.pts[0]).toBeCloseTo(0, 6);
    expect(t.pts[1]).toBeCloseTo(10, 6);
    expect(t.pts[3]).toBeCloseTo(0, 6);
    expect(t.pts[4]).toBeCloseTo(20, 6);
  });
});

describe("patches", () => {
  const a = line(0, 0, 1, 1, 1, "a"), b = line(0, 0, 1, 1, 1, "b"), c = line(0, 0, 1, 1, 1, "c");
  it("add / remove / invert round trip", () => {
    const base = [a, b];
    const add = addStrokes("p", base, [c]);
    const after = applyPatch(base, add);
    expect(after.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(applyPatch(after, invertPatch(add)).map((s) => s.id)).toEqual(["a", "b"]);
    const rem = removeStrokes("p", after, new Set(["a"]));
    const after2 = applyPatch(after, rem);
    expect(after2.map((s) => s.id)).toEqual(["b", "c"]);
    expect(applyPatch(after2, invertPatch(rem)).map((s) => s.id)).toEqual(["a", "b", "c"]); // back in original z-order
  });
  it("replace keeps z-position and inverts cleanly", () => {
    const base = [a, b, c];
    const b2 = { ...b, id: "b2" };
    const patch = replaceStrokes("p", base, new Map([["b", [b2]]]));
    const after = applyPatch(base, patch);
    expect(after.map((s) => s.id)).toEqual(["a", "b2", "c"]);
    expect(applyPatch(after, invertPatch(patch)).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
  it("replace can split one stroke into several", () => {
    const patch = replaceStrokes("p", [a, b], new Map([["a", [{ ...a, id: "a1" }, { ...a, id: "a2" }]]]));
    expect(applyPatch([a, b], patch).map((s) => s.id)).toEqual(["a1", "a2", "b"]);
  });
});

describe("InkStore (with a real IndexedDB)", () => {
  let pageId: string;
  let nbId: string;
  beforeEach(async () => {
    await db.delete();
    await db.open();
    const nb = await repo.createNotebook({ title: "N", coverColorHex: "#000000", template: "lined", folderId: null });
    nbId = nb.id;
    pageId = (await repo.pagesOf(nb.id))[0]!.id;
  });

  it("draws, undoes, redoes and persists", async () => {
    const store = new InkStore(repo.saveInk, repo.loadInk, 10);
    await store.ensureLoaded(pageId);
    const s1 = line(0, 0, 50, 50), s2 = line(0, 50, 50, 0);
    store.commit([addStrokes(pageId, store.strokes(pageId), [s1])]);
    store.commit([addStrokes(pageId, store.strokes(pageId), [s2])]);
    expect(store.strokes(pageId).map((s) => s.id)).toEqual([s1.id, s2.id]);
    store.undo();
    expect(store.strokes(pageId).map((s) => s.id)).toEqual([s1.id]);
    expect(store.canRedo).toBe(true);
    store.redo();
    expect(store.strokes(pageId)).toHaveLength(2);
    store.undo();
    store.commit([addStrokes(pageId, store.strokes(pageId), [line(1, 1, 2, 2)])]);
    expect(store.canRedo).toBe(false); // new action clears redo
    await store.flush();
    const reopened = new InkStore(repo.saveInk, repo.loadInk);
    const loaded = await reopened.ensureLoaded(pageId);
    expect(loaded).toHaveLength(2);
    expect(loaded[0]!.id).toBe(s1.id);
  });

  it("emits append events for new strokes and reset events for undo", async () => {
    const store = new InkStore(repo.saveInk, repo.loadInk, 10);
    await store.ensureLoaded(pageId);
    const events: string[] = [];
    store.subscribe(pageId, (e) => events.push(e.kind));
    store.commit([addStrokes(pageId, store.strokes(pageId), [line(0, 0, 1, 1)])]);
    store.undo();
    store.redo();
    expect(events).toEqual(["append", "reset", "reset"]);
  });

  it("debounces saves", async () => {
    vi.useFakeTimers();
    const persist = vi.fn(async () => {});
    const store = new InkStore(persist, async () => null, 100);
    await store.ensureLoaded(pageId);
    for (let i = 0; i < 5; i++) store.commit([addStrokes(pageId, store.strokes(pageId), [line(0, 0, i, i)])]);
    expect(persist).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(150);
    expect(persist).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("forget() drops history for a deleted page and never resurrects its ink", async () => {
    const store = new InkStore(repo.saveInk, repo.loadInk, 10);
    await store.ensureLoaded(pageId);
    store.commit([addStrokes(pageId, store.strokes(pageId), [line(0, 0, 1, 1)])]);
    store.forget(pageId);
    expect(store.canUndo).toBe(false);
    expect(store.hasUnsaved()).toBe(false);
    const second = await repo.addPage(nbId, pageId);
    await repo.deletePages(nbId, new Set([pageId]), second.id);
    await store.flush();
    expect(await repo.loadInk(pageId)).toBeNull();
  });

  it("one undo reverts a multi-page action", async () => {
    const p2 = (await repo.addPage(nbId, pageId)).id;
    const store = new InkStore(repo.saveInk, repo.loadInk, 10);
    await store.ensureLoaded(pageId);
    await store.ensureLoaded(p2);
    store.commit([addStrokes(pageId, [], [line(0, 0, 1, 1)]), addStrokes(p2, [], [line(0, 0, 2, 2)])]);
    expect(store.undo().sort()).toEqual([pageId, p2].sort());
    expect(store.strokes(pageId)).toHaveLength(0);
    expect(store.strokes(p2)).toHaveLength(0);
  });
});

describe("camera", () => {
  const cam = { zoom: 1, tx: 0, ty: 0 };
  it("zoomAt keeps the point under the finger fixed", () => {
    const before = screenToWorld(cam, 300, 200);
    const z = zoomAt(cam, 300, 200, 2.5);
    const after = screenToWorld(z, 300, 200);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });
  it("clamps zoom and keeps content centered when narrower than the viewport", () => {
    expect(zoomAt(cam, 0, 0, 99).zoom).toBe(5);
    expect(zoomAt(cam, 0, 0, 0.1).zoom).toBe(1);
    const c = clampCamera({ zoom: 1, tx: 123, ty: 0 }, 1000, 800, 800, 5000);
    expect(c.tx).toBe(100);
  });
  it("clamps vertical scrolling to the content", () => {
    const top = clampCamera({ zoom: 1, tx: 0, ty: 500 }, 800, 600, 800, 3000);
    expect(top.ty).toBe(0);
    const bottom = clampCamera({ zoom: 1, tx: 0, ty: -99999 }, 800, 600, 800, 3000);
    expect(bottom.ty).toBe(600 - 3000);
  });
  it("pinch zooms about the midpoint", () => {
    const start = { zoom: 1, tx: 0, ty: 0 };
    const w = screenToWorld(start, 400, 300);
    const out = pinch(start, { x: 400, y: 300 }, 100, { x: 400, y: 300 }, 250);
    expect(out.zoom).toBeCloseTo(2.5, 6);
    const w2 = screenToWorld(out, 400, 300);
    expect(w2.x).toBeCloseTo(w.x, 6);
    expect(w2.y).toBeCloseTo(w.y, 6);
  });
});
