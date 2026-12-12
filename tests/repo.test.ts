import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/db/db";
import * as repo from "../src/db/repo";

/** Runs the REAL repository against fake-indexeddb (same Dexie code path as the browser). */
beforeEach(async () => {
  await db.delete();
  await db.open();
});

/** Notebook with `count` pages; each page carries unique "ink" so we can prove content stays attached. */
async function makeNotebook(count: number) {
  const nb = await repo.createNotebook({ title: "Test", coverColorHex: "#3B5BDB", template: "lined", folderId: null });
  for (let i = 1; i < count; i++) {
    const pages = await repo.pagesOf(nb.id);
    await repo.addPage(nb.id, pages[pages.length - 1]!.id);
  }
  const pages = await repo.pagesOf(nb.id);
  for (const [i, p] of pages.entries()) await repo.saveInk(p.id, `drawing-${i + 1}`);
  return { nb, ids: pages.map((p) => p.id) };
}

async function ink(notebookId: string): Promise<string[]> {
  const pages = await repo.pagesOf(notebookId);
  return Promise.all(pages.map(async (p) => (await repo.loadInk(p.id)) ?? ""));
}
const idsOf = async (nbId: string) => (await repo.pagesOf(nbId)).map((p) => p.id);

describe("deleting pages (regression: wrong page deleted)", () => {
  it("page 1 removes only page 1", async () => {
    const { nb, ids } = await makeNotebook(5);
    const r = await repo.deletePages(nb.id, new Set([ids[0]!]), ids[0]!);
    expect(r.ok && r.plan.nextSelection).toBe(ids[1]);
    expect(await idsOf(nb.id)).toEqual(ids.slice(1));
    expect(await ink(nb.id)).toEqual(["drawing-2", "drawing-3", "drawing-4", "drawing-5"]);
  });
  it("page 2 keeps page 1 and the rest", async () => {
    const { nb, ids } = await makeNotebook(5);
    await repo.deletePages(nb.id, new Set([ids[1]!]), ids[1]!);
    expect(await idsOf(nb.id)).toEqual([ids[0], ids[2], ids[3], ids[4]]);
    expect(await ink(nb.id)).toEqual(["drawing-1", "drawing-3", "drawing-4", "drawing-5"]);
  });
  it("a middle page", async () => {
    const { nb, ids } = await makeNotebook(5);
    await repo.deletePages(nb.id, new Set([ids[2]!]), null);
    expect(await ink(nb.id)).toEqual(["drawing-1", "drawing-2", "drawing-4", "drawing-5"]);
  });
  it("the last page", async () => {
    const { nb, ids } = await makeNotebook(5);
    const r = await repo.deletePages(nb.id, new Set([ids[4]!]), ids[4]!);
    expect(r.ok && r.plan.nextSelection).toBe(ids[3]);
    expect(await ink(nb.id)).toEqual(["drawing-1", "drawing-2", "drawing-3", "drawing-4"]);
  });
  it("every page can be deleted individually and nothing else is affected", async () => {
    for (let target = 0; target < 4; target++) {
      const { nb, ids } = await makeNotebook(4);
      await repo.deletePages(nb.id, new Set([ids[target]!]), null);
      const left = await idsOf(nb.id);
      expect(left).toHaveLength(3);
      expect(left).not.toContain(ids[target]);
      ids.forEach((id, i) => { if (i !== target) expect(left).toContain(id); });
      expect(await repo.loadInk(ids[target]!)).toBeNull(); // deleted page's ink is gone too
    }
  });
  it("keeps orderIndex contiguous", async () => {
    const { nb, ids } = await makeNotebook(6);
    await repo.deletePages(nb.id, new Set([ids[1]!, ids[4]!]), null);
    expect((await repo.pagesOf(nb.id)).map((p) => p.orderIndex)).toEqual([0, 1, 2, 3]);
  });
  it("cannot delete the last remaining page or every page", async () => {
    const one = await makeNotebook(1);
    expect(await repo.deletePages(one.nb.id, new Set([one.ids[0]!]), one.ids[0]!)).toEqual({ ok: false, error: "wouldDeleteAllPages" });
    expect(await idsOf(one.nb.id)).toHaveLength(1);
    const three = await makeNotebook(3);
    expect(await repo.deletePages(three.nb.id, new Set(three.ids), null)).toEqual({ ok: false, error: "wouldDeleteAllPages" });
    expect(await idsOf(three.nb.id)).toHaveLength(3);
  });
  it("never touches other notebooks and ignores foreign ids", async () => {
    const a = await makeNotebook(3);
    const b = await makeNotebook(3);
    await repo.deletePages(a.nb.id, new Set([a.ids[0]!]), null);
    expect(await idsOf(b.nb.id)).toEqual(b.ids);
    expect(await repo.deletePages(a.nb.id, new Set([b.ids[0]!]), null)).toEqual({ ok: false, error: "nothingToDelete" });
    expect(await idsOf(b.nb.id)).toHaveLength(3);
  });
});

describe("pages", () => {
  it("reorder preserves identity and ink", async () => {
    const { nb, ids } = await makeNotebook(4);
    await repo.reorderPages(nb.id, [0], 4);
    expect(await idsOf(nb.id)).toEqual([ids[1], ids[2], ids[3], ids[0]]);
    expect(await ink(nb.id)).toEqual(["drawing-2", "drawing-3", "drawing-4", "drawing-1"]);
  });
  it("duplicate copies ink into a new page right after the original", async () => {
    const { nb, ids } = await makeNotebook(2);
    const copy = await repo.duplicatePage(ids[0]!);
    expect(copy).not.toBeNull();
    expect(copy!.id).not.toBe(ids[0]);
    expect(await ink(nb.id)).toEqual(["drawing-1", "drawing-1", "drawing-2"]);
  });
  it("changing paper keeps the drawing", async () => {
    const { nb, ids } = await makeNotebook(1);
    await repo.updatePagePaper(ids[0]!, { template: "graph", backgroundHex: "#112233" });
    expect(await ink(nb.id)).toEqual(["drawing-1"]);
    expect((await repo.pagesOf(nb.id))[0]!.template).toBe("graph");
  });
  it("a new page has the same paper as the page it follows, but none of its handwriting", async () => {
    const { nb, ids } = await makeNotebook(2);
    await repo.updatePagePaper(ids[0]!, { template: "dotted", backgroundHex: "#FFF8E1", spacing: 40, margins: { top: 90, left: 80, bottom: 70, right: 60 }, width: 420, height: 595 });
    await repo.addObject({ pageId: ids[0]!, kind: "text", x: 1, y: 1, w: 50, h: 20, text: { text: "hi", fontSize: 18, color: "#000000", bold: false, italic: false, align: "left", fontKey: "sans" } });
    const next = await repo.addPage(nb.id, ids[0]!);
    expect(next.template).toBe("dotted");
    expect(next.backgroundHex).toBe("#FFF8E1");
    expect(next.spacing).toBe(40);
    expect(next.margins).toEqual({ top: 90, left: 80, bottom: 70, right: 60 });
    expect([next.width, next.height]).toEqual([420, 595]);
    expect(await repo.loadInk(next.id)).toBeNull(); // no handwriting copied
    expect(await db.objects.where("pageId").equals(next.id).count()).toBe(0); // no objects copied
    expect(await idsOf(nb.id)).toEqual([ids[0], next.id, ids[1]]); // placed right after it
  });
  it("with no page given it follows the last page", async () => {
    const { nb, ids } = await makeNotebook(2);
    await repo.updatePagePaper(ids[1]!, { template: "graph", backgroundHex: "#E7F5FF" });
    const next = await repo.addPage(nb.id, null);
    expect(next.template).toBe("graph");
    expect(next.backgroundHex).toBe("#E7F5FF");
    expect(await idsOf(nb.id)).toEqual([...ids, next.id]);
  });
  it("blank gives default paper; a chosen template keeps the colours and size but uses that template's spacing", async () => {
    const { nb, ids } = await makeNotebook(1);
    await repo.updatePagePaper(ids[0]!, { template: "dotted", backgroundHex: "#FFF8E1", width: 420, height: 595 });
    const blank = await repo.addPage(nb.id, ids[0]!, { blank: true });
    expect([blank.template, blank.backgroundHex, blank.width, blank.spacing]).toEqual(["lined", "#FFFFFF", 612, 28]);
    const graph = await repo.addPage(nb.id, ids[0]!, { template: "graph" });
    expect(graph.template).toBe("graph");
    expect(graph.backgroundHex).toBe("#FFF8E1");
    expect([graph.width, graph.height]).toEqual([420, 595]);
    expect(graph.spacing).toBe(20); // graph's own default
    const like = await repo.addPage(nb.id, blank.id, { likePageId: ids[0]! });
    expect(like.template).toBe("dotted");
  });
  it("insert after places the page right behind the reference page", async () => {
    const { nb, ids } = await makeNotebook(3);
    const p = await repo.addPage(nb.id, ids[0]!);
    expect(await idsOf(nb.id)).toEqual([ids[0], p.id, ids[1], ids[2]]);
  });
  it("moving pages keeps at least one page in the source", async () => {
    const a = await makeNotebook(2);
    const b = await makeNotebook(1);
    const moved = await repo.movePagesToNotebook(new Set(a.ids), a.nb.id, b.nb.id);
    expect(moved).toBe(1);
    expect(await idsOf(a.nb.id)).toHaveLength(1);
    expect(await idsOf(b.nb.id)).toHaveLength(2);
  });
  it("ink saves for deleted pages are ignored", async () => {
    const { nb, ids } = await makeNotebook(2);
    await repo.deletePages(nb.id, new Set([ids[0]!]), null);
    await repo.saveInk(ids[0]!, "late-write");
    expect(await repo.loadInk(ids[0]!)).toBeNull();
  });
});

describe("folders and notebooks", () => {
  it("nests folders and refuses cycles", async () => {
    const a = await repo.createFolder({ name: "A", parentId: null });
    const b = await repo.createFolder({ name: "B", parentId: a.id });
    const c = await repo.createFolder({ name: "C", parentId: b.id });
    expect(await repo.moveFolder(a.id, c.id)).toBe(false);
    expect(await repo.moveFolder(a.id, a.id)).toBe(false);
    expect(await repo.moveFolder(c.id, null)).toBe(true);
    expect((await db.folders.get(c.id))!.parentId).toBeNull();
  });
  it("deleting a folder cascades to subfolders, notebooks, pages and ink", async () => {
    const a = await repo.createFolder({ name: "A", parentId: null });
    const b = await repo.createFolder({ name: "B", parentId: a.id });
    const nb = await repo.createNotebook({ title: "N", coverColorHex: "#000000", template: "grid", folderId: b.id });
    const pages = await repo.pagesOf(nb.id);
    await repo.saveInk(pages[0]!.id, "x");
    const keep = await repo.createNotebook({ title: "Keep", coverColorHex: "#000000", template: "grid", folderId: null });
    await repo.deleteFolder(a.id);
    expect(await db.folders.count()).toBe(0);
    expect(await db.notebooks.toArray().then((r) => r.map((n) => n.id))).toEqual([keep.id]);
    expect(await db.ink.count()).toBe(0);
    expect(await db.pages.count()).toBe(1); // only Keep's first page
  });
  it("duplicate notebook copies pages and ink with fresh ids", async () => {
    const { nb, ids } = await makeNotebook(2);
    const copy = await repo.duplicateNotebook(nb.id);
    expect(copy!.title).toBe("Test copy");
    const copyPages = await repo.pagesOf(copy!.id);
    expect(copyPages).toHaveLength(2);
    expect(copyPages.map((p) => p.id).some((id) => ids.includes(id))).toBe(false);
    expect(await ink(copy!.id)).toEqual(["drawing-1", "drawing-2"]);
    expect(await ink(nb.id)).toEqual(["drawing-1", "drawing-2"]);
  });
  it("deleting a notebook removes its pages and ink only", async () => {
    const a = await makeNotebook(2);
    const b = await makeNotebook(2);
    await repo.deleteNotebook(a.nb.id);
    expect(await db.pages.count()).toBe(2);
    expect(await db.ink.count()).toBe(2);
    expect(await ink(b.nb.id)).toEqual(["drawing-1", "drawing-2"]);
  });
  it("a new notebook starts with one page using the chosen template", async () => {
    const nb = await repo.createNotebook({ title: "  ", coverColorHex: "#111111", template: "cornell", folderId: null });
    expect(nb.title).toBe("Untitled Notebook");
    const pages = await repo.pagesOf(nb.id);
    expect(pages).toHaveLength(1);
    expect(pages[0]!.template).toBe("cornell");
  });
});

describe("changing the page type", () => {
  it("changes the paper but keeps handwriting and objects, and follows default spacing", async () => {
    const { nb, ids } = await makeNotebook(3);
    await repo.updatePagePaper(ids[1]!, { spacing: 33 }); // custom spacing on page 2
    await repo.addObject({ pageId: ids[0]!, kind: "text", x: 1, y: 1, w: 50, h: 20, text: { text: "hi", fontSize: 18, color: "#000000", bold: false, italic: false, align: "left", fontKey: "sans" } });
    const previous = await repo.changePageType([ids[0]!, ids[1]!], "graph");
    expect(previous.map((p) => p.template)).toEqual(["lined", "lined"]);
    const pages = await repo.pagesOf(nb.id);
    expect(pages.map((p) => p.template)).toEqual(["graph", "graph", "lined"]);
    expect(pages[0]!.spacing).toBe(20); // was the lined default (28) -> graph default
    expect(pages[1]!.spacing).toBe(33); // custom spacing is kept
    expect(await ink(nb.id)).toEqual(["drawing-1", "drawing-2", "drawing-3"]); // handwriting untouched
    expect(await db.objects.count()).toBe(1);
  });
  it("can be undone and ignores pages that no longer exist", async () => {
    const { nb, ids } = await makeNotebook(2);
    const previous = await repo.changePageType([ids[0]!, "gone"], "dotted");
    expect(previous).toHaveLength(1);
    expect((await repo.pagesOf(nb.id))[0]!.template).toBe("dotted");
    await repo.restorePageTypes(previous);
    const p = (await repo.pagesOf(nb.id))[0]!;
    expect([p.template, p.spacing]).toEqual(["lined", 28]);
  });
});
