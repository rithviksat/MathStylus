import { beforeEach, describe, expect, it } from "vitest";
import { db, type ObjectRow, type TextData } from "../src/db/db";
import * as repo from "../src/db/repo";
import { InkStore } from "../src/ink/store";
import { addStrokes } from "../src/ink/history";
import { changeObject, createObject, duplicateWithUndo, removeObjects } from "../src/notebook/objectOps";
import { exportBackup, parseBackup, restoreBackup } from "../src/db/backup";
import type { Stroke } from "../src/ink/types";

const text = (t: string): TextData => ({ text: t, fontSize: 18, color: "#000000", bold: false, italic: false, align: "left", fontKey: "sans" });
const box = (pageId: string, t = "hello", x = 40, y = 60) => ({ pageId, kind: "text" as const, x, y, w: 200, h: 40, text: text(t) });
const stroke = (id: string): Stroke => ({ id, tool: "pen", color: "#000", width: 2, opacity: 1, pts: [0, 0, 0.5, 10, 10, 0.5] });

let nbId: string;
let pageId: string;
beforeEach(async () => {
  await db.delete();
  await db.open();
  const nb = await repo.createNotebook({ title: "N", coverColorHex: "#000000", template: "lined", folderId: null });
  nbId = nb.id;
  pageId = (await repo.pagesOf(nb.id))[0]!.id;
});

describe("objects repository", () => {
  it("adds objects on top of each other and lists them in z order", async () => {
    const a = await repo.addObject(box(pageId, "a"));
    const b = await repo.addObject(box(pageId, "b"));
    expect(b.z).toBeGreaterThan(a.z);
    expect((await repo.objectsOf(pageId)).map((o) => o.text!.text)).toEqual(["a", "b"]);
  });

  it("updates, duplicates (offset, on top) and deletes", async () => {
    const a = await repo.addObject(box(pageId, "a", 10, 20));
    await repo.updateObject(a.id, { x: 99 });
    expect((await db.objects.get(a.id))!.x).toBe(99);
    const copy = (await repo.duplicateObject(a.id))!;
    expect(copy.id).not.toBe(a.id);
    expect(copy.x).toBe(99 + 18);
    expect(copy.z).toBeGreaterThan(a.z);
    await repo.deleteObjects([a.id]);
    expect(await repo.objectsOf(pageId)).toHaveLength(1);
  });

  it("refuses to add to a page that does not exist, and ignores restores for deleted pages", async () => {
    await expect(repo.addObject(box("missing"))).rejects.toThrow();
    const a = await repo.addObject(box(pageId));
    const extra = await repo.addPage(nbId, pageId);
    await repo.deletePages(nbId, new Set([pageId]), extra.id);
    await repo.putObject(a); // page is gone: must not resurrect
    expect(await db.objects.count()).toBe(0);
  });

  it("deleting pages, notebooks and folders removes their objects (and only theirs)", async () => {
    const p2 = await repo.addPage(nbId, pageId);
    await repo.addObject(box(pageId, "one"));
    await repo.addObject(box(p2.id, "two"));
    await repo.deletePages(nbId, new Set([pageId]), p2.id);
    expect((await db.objects.toArray()).map((o) => o.text!.text)).toEqual(["two"]);

    const f = await repo.createFolder({ name: "F", parentId: null });
    const nb2 = await repo.createNotebook({ title: "N2", coverColorHex: "#000000", template: "lined", folderId: f.id });
    const q = (await repo.pagesOf(nb2.id))[0]!;
    await repo.addObject(box(q.id, "in folder"));
    await repo.deleteFolder(f.id);
    expect((await db.objects.toArray()).map((o) => o.text!.text)).toEqual(["two"]);
    await repo.deleteNotebook(nbId);
    expect(await db.objects.count()).toBe(0);
  });

  it("duplicating a page or notebook clones its objects with new ids", async () => {
    const o = await repo.addObject(box(pageId, "keep me"));
    const copy = (await repo.duplicatePage(pageId))!;
    const cloned = await repo.objectsOf(copy.id);
    expect(cloned).toHaveLength(1);
    expect(cloned[0]!.id).not.toBe(o.id);
    expect(cloned[0]!.text!.text).toBe("keep me");
    const nb2 = (await repo.duplicateNotebook(nbId))!;
    const pages = await repo.pagesOf(nb2.id);
    const all = (await Promise.all(pages.map((p) => repo.objectsOf(p.id)))).flat();
    expect(all).toHaveLength(2);
  });
});

describe("one undo history for ink and objects", () => {
  it("undoes and redoes in the order things happened", async () => {
    const store = new InkStore(repo.saveInk, repo.loadInk, 10);
    await store.ensureLoaded(pageId);
    store.commit([addStrokes(pageId, store.strokes(pageId), [stroke("s1")])]);
    const o = await createObject(store, box(pageId, "label"));
    store.commit([addStrokes(pageId, store.strokes(pageId), [stroke("s2")])]);

    store.undo(); // removes s2
    expect(store.strokes(pageId).map((s) => s.id)).toEqual(["s1"]);
    expect(await db.objects.count()).toBe(1);
    store.undo(); // removes the text box
    await store.settled();
    expect(await db.objects.count()).toBe(0);
    store.undo(); // removes s1
    expect(store.strokes(pageId)).toHaveLength(0);
    expect(store.canUndo).toBe(false);

    store.redo(); // s1
    store.redo(); // text box returns with the same id
    await store.settled();
    expect((await db.objects.get(o.id))?.text?.text).toBe("label");
    store.redo(); // s2
    expect(store.strokes(pageId).map((s) => s.id)).toEqual(["s1", "s2"]);
  });

  it("undoing an edit restores the exact previous geometry and text", async () => {
    const store = new InkStore(repo.saveInk, repo.loadInk, 10);
    const o = await createObject(store, box(pageId, "before", 10, 10));
    const edited = await changeObject(store, o, { x: 120, y: 90, text: text("after") });
    expect(edited.x).toBe(120);
    store.undo();
    await store.settled();
    expect(await db.objects.get(o.id)).toMatchObject({ x: 10, y: 10, text: { text: "before" } });
    store.redo();
    await store.settled();
    expect(await db.objects.get(o.id)).toMatchObject({ x: 120, y: 90, text: { text: "after" } });
  });

  it("undoing a delete brings all removed objects back; duplicate can be undone", async () => {
    const store = new InkStore(repo.saveInk, repo.loadInk, 10);
    const a = await repo.addObject(box(pageId, "a"));
    const b = await repo.addObject(box(pageId, "b"));
    await removeObjects(store, [a.id, b.id]);
    expect(await db.objects.count()).toBe(0);
    store.undo();
    await store.settled();
    expect((await repo.objectsOf(pageId)).map((o) => o.id).sort()).toEqual([a.id, b.id].sort());
    const copy = (await duplicateWithUndo(store, a.id))!;
    expect(await db.objects.count()).toBe(3);
    store.undo();
    await store.settled();
    expect(await db.objects.get(copy.id)).toBeUndefined();
  });

  it("forgetting a deleted page drops its object commands from history", async () => {
    const store = new InkStore(repo.saveInk, repo.loadInk, 10);
    await createObject(store, box(pageId));
    expect(store.canUndo).toBe(true);
    store.forget(pageId);
    expect(store.canUndo).toBe(false);
  });
});

describe("backup with objects", () => {
  it("round-trips text boxes", async () => {
    await repo.addObject(box(pageId, "saved text"));
    const backup = await exportBackup();
    expect(backup.version).toBe(2);
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    await db.delete(); await db.open();
    if (parsed.ok) await restoreBackup(parsed.file);
    const rows = await db.objects.toArray();
    expect(rows).toHaveLength(1);
    expect((rows[0] as ObjectRow).text!.text).toBe("saved text");
  });

  it("still restores a version-1 backup that has no objects", async () => {
    const backup = await exportBackup();
    const v1 = JSON.stringify({ ...backup, version: 1, objects: undefined });
    const parsed = parseBackup(v1);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) await restoreBackup(parsed.file);
    expect(await db.notebooks.count()).toBe(1);
    expect(await db.objects.count()).toBe(0);
  });

  it("rejects objects that point at missing pages", () => {
    const bad = { app: "MathStylus", version: 2, folders: [], notebooks: [], pages: [], ink: [], settings: [], objects: [{ id: "o", pageId: "nope" }] };
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
  });
});

describe("database upgrade", () => {
  it("opening an existing version-1 database with the new schema keeps all data and adds objects", async () => {
    const Dexie = (await import("dexie")).default;
    const { MathStylusDB } = await import("../src/db/db");
    const name = "upgrade-test";
    await Dexie.delete(name);
    const old = new Dexie(name);
    old.version(1).stores({ folders: "id, parentId", notebooks: "id, folderId, modifiedAt, lastOpenedAt", pages: "id, notebookId, [notebookId+orderIndex]", ink: "pageId", settings: "key" });
    await old.open();
    await old.table("notebooks").add({ id: "n1", folderId: null, title: "Kept", coverColorHex: "#000000", isPinned: false, createdAt: 1, modifiedAt: 1, lastOpenedAt: null });
    await old.table("ink").add({ pageId: "p1", data: "{\"v\":1,\"s\":[]}", updatedAt: 1 });
    old.close();

    const upgraded = new MathStylusDB(name);
    await upgraded.open();
    expect((await upgraded.notebooks.get("n1"))!.title).toBe("Kept");
    expect((await upgraded.ink.get("p1"))!.data).toContain("\"v\":1");
    expect(await upgraded.objects.count()).toBe(0); // new table exists and is empty
    upgraded.close();
    await Dexie.delete(name);
  });
});

describe("images are stored as bytes, not Blobs", () => {
  it("round-trips an image object and a notebook cover through a backup", async () => {
    const { dataUrlToStored, storedToDataUrl, asBlob } = await import("../src/db/image");
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 250, 251, 252]);
    const stored = { bytes: bytes.buffer, type: "image/png" };
    expect(dataUrlToStored(storedToDataUrl(stored) as string)).toEqual(stored);
    expect(asBlob(stored)!.type).toBe("image/png");
    expect(asBlob(stored)!.size).toBe(10);

    await repo.addObject({ pageId, kind: "image", x: 0, y: 0, w: 100, h: 50, image: { data: stored, naturalW: 200, naturalH: 100 } });
    await db.notebooks.update(nbId, { coverImage: stored });
    const backup = await exportBackup();
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    await db.delete(); await db.open();
    if (parsed.ok) await restoreBackup(parsed.file);
    const obj = (await db.objects.toArray())[0]!;
    expect(new Uint8Array(obj.image!.data.bytes)).toEqual(bytes);
    expect(obj.image!.data.type).toBe("image/png");
    const cover = (await db.notebooks.get(nbId))!.coverImage as { bytes: ArrayBuffer; type: string };
    expect(new Uint8Array(cover.bytes)).toEqual(bytes);
  });
});
