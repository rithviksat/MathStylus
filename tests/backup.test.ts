import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/db/db";
import * as repo from "../src/db/repo";
import { exportBackup, parseBackup, restoreBackup } from "../src/db/backup";

beforeEach(async () => { await db.delete(); await db.open(); });

async function seed() {
  const f = await repo.createFolder({ name: "Maths", parentId: null });
  const nb = await repo.createNotebook({ title: "Algebra", coverColorHex: "#112233", template: "grid", folderId: f.id });
  const p2 = await repo.addPage(nb.id, null);
  const pages = await repo.pagesOf(nb.id);
  await repo.saveInk(pages[0]!.id, "ink-one");
  await repo.saveInk(p2.id, "ink-two");
  await db.settings.put({ key: "pagePresets", value: [{ id: "x" }] });
  return { f, nb, pages };
}

describe("backup", () => {
  it("round-trips the whole library", async () => {
    const { nb } = await seed();
    const backup = await exportBackup();
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    await db.delete(); await db.open();
    expect(await db.notebooks.count()).toBe(0);
    if (parsed.ok) await restoreBackup(parsed.file);
    expect(await db.folders.count()).toBe(1);
    expect((await db.notebooks.get(nb.id))!.title).toBe("Algebra");
    const pages = await repo.pagesOf(nb.id);
    expect(pages.map((p) => p.orderIndex)).toEqual([0, 1]);
    expect(await Promise.all(pages.map((p) => repo.loadInk(p.id)))).toEqual(["ink-one", "ink-two"]);
    expect((await db.settings.get("pagePresets"))!.value).toEqual([{ id: "x" }]);
  });

  it("replaces existing data on restore", async () => {
    await seed();
    const backup = await exportBackup();
    await repo.createNotebook({ title: "Extra", coverColorHex: "#000000", template: "lined", folderId: null });
    expect(await db.notebooks.count()).toBe(2);
    const parsed = parseBackup(JSON.stringify(backup));
    if (parsed.ok) await restoreBackup(parsed.file);
    expect(await db.notebooks.count()).toBe(1);
  });

  it("rejects bad files without touching data", async () => {
    await seed();
    expect(parseBackup("nope").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: "Other" })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: "MathStylus", version: 2 })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: "MathStylus", version: 1, folders: [], notebooks: [], pages: [{ id: "p", notebookId: "missing" }], ink: [], settings: [] })).ok).toBe(false);
    expect(await db.notebooks.count()).toBe(1);
  });

  it("a failing restore leaves existing data untouched (atomic)", async () => {
    await seed();
    const backup = await exportBackup();
    backup.pages.push({ ...backup.pages[0]! }); // duplicate primary key => bulkAdd throws
    await expect(restoreBackup(backup)).rejects.toBeTruthy();
    expect(await db.notebooks.count()).toBe(1);
    expect(await db.pages.count()).toBe(2);
  });
});
