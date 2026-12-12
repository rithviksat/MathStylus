import { describe, expect, it } from "vitest";
import { planPageDeletion } from "../src/notebook/pageDeletion";
import { computeVerticalLayout, currentPageIndex, visibleRange } from "../src/notebook/verticalLayout";
import { makeTemplateGeometry, matchPageSize, STANDARD_INSETS } from "../src/notebook/templates";

const ids = ["p1", "p2", "p3", "p4", "p5"];
const plan = (deleting: string[], selected: string | null) => planPageDeletion(ids, new Set(deleting), selected);

describe("page deletion (regression: wrong page deleted)", () => {
  it("deleting page 1 deletes only page 1", () => {
    const r = plan(["p1"], "p1");
    expect(r.ok && r.plan.deletedIds).toEqual(["p1"]);
    expect(r.ok && r.plan.survivorIds).toEqual(["p2", "p3", "p4", "p5"]);
    expect(r.ok && r.plan.nextSelection).toBe("p2");
  });
  it("deleting page 2 never touches page 1", () => {
    const r = plan(["p2"], "p2");
    expect(r.ok && r.plan.survivorIds).toEqual(["p1", "p3", "p4", "p5"]);
    expect(r.ok && r.plan.nextSelection).toBe("p3");
  });
  it("deleting a middle page", () => {
    const r = plan(["p3"], "p3");
    expect(r.ok && r.plan.survivorIds).toEqual(["p1", "p2", "p4", "p5"]);
    expect(r.ok && r.plan.nextSelection).toBe("p4");
  });
  it("deleting the last page selects the previous one", () => {
    const r = plan(["p5"], "p5");
    expect(r.ok && r.plan.survivorIds).toEqual(["p1", "p2", "p3", "p4"]);
    expect(r.ok && r.plan.nextSelection).toBe("p4");
  });
  it("every position deletes exactly that page", () => {
    ids.forEach((id) => {
      const r = plan([id], null);
      expect(r.ok && r.plan.deletedIds).toEqual([id]);
      expect(r.ok && r.plan.survivorIds.length).toBe(4);
      expect(r.ok && r.plan.survivorIds.includes(id)).toBe(false);
    });
  });
  it("keeps the viewed page when another page is deleted", () => {
    const r = plan(["p1"], "p4");
    expect(r.ok && r.plan.nextSelection).toBe("p4");
  });
  it("multi delete falls back to the nearest survivor", () => {
    const a = plan(["p4", "p5"], "p5");
    expect(a.ok && a.plan.deletedIds).toEqual(["p4", "p5"]);
    expect(a.ok && a.plan.nextSelection).toBe("p3");
    const b = plan(["p1", "p2"], "p1");
    expect(b.ok && b.plan.nextSelection).toBe("p3");
  });
  it("ignores unknown ids and request order", () => {
    expect(planPageDeletion(ids, new Set(["zzz"]), "p1")).toEqual({ ok: false, error: "nothingToDelete" });
    const r = planPageDeletion(ids, new Set(["p4", "p2"]), null);
    expect(r.ok && r.plan.deletedIds).toEqual(["p2", "p4"]);
  });
  it("rejects deleting every page and empty requests", () => {
    expect(planPageDeletion(ids, new Set(ids), null)).toEqual({ ok: false, error: "wouldDeleteAllPages" });
    expect(planPageDeletion(["only"], new Set(["only"]), "only")).toEqual({ ok: false, error: "wouldDeleteAllPages" });
    expect(plan([], "p1")).toEqual({ ok: false, error: "nothingToDelete" });
  });
});

describe("vertical layout", () => {
  const pages = (n: number, w = 600, h = 800) => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, width: w, height: h }));
  it("stacks pages in order without overlap", () => {
    const r = computeVerticalLayout(pages(4), 1000, { maxPageWidth: 900, horizontalMargin: 24, spacing: 20, topInset: 10, bottomInset: 100 });
    expect(r.frames.map((f) => f.id)).toEqual(["q0", "q1", "q2", "q3"]);
    for (let i = 1; i < r.frames.length; i++) expect(r.frames[i]!.y).toBeCloseTo(r.frames[i - 1]!.maxY + 20, 6);
    expect(r.frames[0]!.y).toBe(10);
    expect(r.contentHeight).toBeCloseTo(r.frames[3]!.maxY + 100, 6);
  });
  it("caps width and centers", () => {
    const f = computeVerticalLayout(pages(1), 1400, { maxPageWidth: 900 }).frames[0]!;
    expect(f.width).toBe(900);
    expect(f.x).toBeCloseTo(250, 6);
    expect(f.scale).toBeCloseTo(1.5, 6);
  });
  it("shrinks on narrow viewports", () => {
    const f = computeVerticalLayout(pages(1), 500, { horizontalMargin: 24 }).frames[0]!;
    expect(f.width).toBeCloseTo(452, 6);
    expect(f.height).toBeCloseTo(800 * (452 / 600), 6);
  });
  it("keeps aspect for mixed sizes and handles empty", () => {
    const r = computeVerticalLayout([{ id: "a", width: 612, height: 792 }, { id: "b", width: 700, height: 700 }], 800);
    expect(r.frames[0]!.height / r.frames[0]!.width).toBeCloseTo(792 / 612, 6);
    expect(r.frames[1]!.height / r.frames[1]!.width).toBeCloseTo(1, 6);
    expect(computeVerticalLayout([], 800, { topInset: 16, bottomInset: 140 }).contentHeight).toBe(156);
  });
  it("selects the visible window", () => {
    const f = computeVerticalLayout(pages(10), 800).frames;
    expect(visibleRange(f, f[4]!.y + 10, f[4]!.y + 100, 0)).toEqual([4, 5]);
    const [s, e] = visibleRange(f, f[4]!.y + 10, f[4]!.y + 100, 1100);
    expect(s).toBeLessThanOrEqual(3);
    expect(e).toBeGreaterThanOrEqual(6);
    expect(s).toBeGreaterThan(0);
    const [s2, e2] = visibleRange(f, 1e9, 1e9 + 10, 0);
    expect(e2 - s2).toBe(0);
  });
  it("finds the current page", () => {
    const f = computeVerticalLayout(pages(3), 800).frames;
    expect(currentPageIndex(f, f[1]!.y + 5)).toBe(1);
    expect(currentPageIndex(f, -500)).toBe(0);
    expect(currentPageIndex(f, 1e9)).toBe(2);
    expect(currentPageIndex(f, f[0]!.maxY + 3)).toBe(0);
    expect(currentPageIndex([], 0)).toBeNull();
  });
});

describe("template geometry", () => {
  const make = (kind: Parameters<typeof makeTemplateGeometry>[0], spacing = 24) => makeTemplateGeometry(kind, 612, 792, spacing, STANDARD_INSETS);
  const zero = { top: 0, left: 0, bottom: 0, right: 0 };
  it("blank is empty", () => expect(make("blank")).toEqual({ segments: [], dots: [] }));
  it("lined has only horizontal lines inside margins", () => {
    const g = make("lined");
    expect(g.segments.length).toBeGreaterThan(0);
    expect(g.segments.every((s) => s.y1 === s.y2 && s.x1 === 36 && s.x2 === 576 && s.y1 >= 36 && s.y1 <= 756)).toBe(true);
  });
  it("grid has both directions", () => {
    const g = make("grid");
    expect(g.segments.some((s) => s.y1 === s.y2)).toBe(true);
    expect(g.segments.some((s) => s.x1 === s.x2)).toBe(true);
  });
  it("dotted counts", () => {
    const g = makeTemplateGeometry("dotted", 100, 100, 10, zero);
    expect(g.dots.length).toBe(121);
    expect(g.segments.length).toBe(0);
  });
  it("graph has a major line every fifth", () => {
    const g = makeTemplateGeometry("graph", 200, 200, 10, zero);
    expect(g.segments.filter((s) => s.y1 === s.y2 && s.weight === "major").map((s) => s.y1)).toEqual([0, 50, 100, 150, 200]);
  });
  it("math grid has axes, cornell has 3 major lines, worksheet 2 major + 4 minor", () => {
    expect(make("mathGrid", 20).segments.filter((s) => s.weight === "major").length).toBeGreaterThanOrEqual(2);
    expect(make("cornell").segments.filter((s) => s.weight === "major").length).toBe(3);
    const w = make("worksheet");
    expect(w.segments.filter((s) => s.weight === "major").length).toBe(2);
    expect(w.segments.filter((s) => s.weight === "minor").length).toBe(4);
  });
  it("degenerate margins give empty; tiny spacing is clamped", () => {
    expect(makeTemplateGeometry("grid", 50, 50, 10, { top: 30, left: 30, bottom: 30, right: 30 })).toEqual({ segments: [], dots: [] });
    expect(makeTemplateGeometry("lined", 100, 100, 0, zero).segments.length).toBe(26);
  });
  it("matches page sizes", () => {
    expect(matchPageSize(595, 842)).toBe("a4");
    expect(matchPageSize(1, 1)).toBeNull();
  });
});
