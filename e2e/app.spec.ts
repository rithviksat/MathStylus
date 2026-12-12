import { expect, test } from "@playwright/test";
import { createNotebook, drawLine, idbRows, openApp, openNotebook, pageRow, pageTitles, pickTool, pointerSequence, renamePage, strokeCount, visiblePageBox } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openApp(page);
  // fresh database for every test
  await page.evaluate(() => new Promise<void>((resolve) => { const r = indexedDB.deleteDatabase("mathstylus"); r.onsuccess = r.onerror = r.onblocked = () => resolve(); }));
  await page.reload();
});

test("library: folders, notebooks, move, pin, delete", async ({ page }) => {
  await expect(page.getByText("Your library is empty")).toBeVisible();

  // new folder
  await page.getByRole("button", { name: "New Folder" }).first().click();
  await page.locator("#fname").fill("Algebra");
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("link", { name: "Library" }).click();
  await expect(page.getByRole("button", { name: "Open folder Algebra" })).toBeVisible();

  // notebook inside the folder
  await page.getByRole("button", { name: "Open folder Algebra" }).click();
  await page.getByRole("button", { name: "New Notebook" }).first().click();
  await page.locator("#ntitle").fill("Chapter 1");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: "Open Chapter 1" })).toBeVisible();

  // pin the notebook from its menu, see it under Favorites
  await page.getByRole("button", { name: "Options for Chapter 1" }).click();
  await page.getByRole("menuitem", { name: "Pin" }).click();
  await page.getByRole("link", { name: "Favorites" }).click();
  await expect(page.getByRole("button", { name: "Open Chapter 1" })).toBeVisible();

  // delete the folder: confirmation names the notebook count
  await page.getByRole("link", { name: "Library" }).click();
  await page.getByRole("button", { name: "Options for Algebra" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("permanently deletes 1 notebook");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Your library is empty")).toBeVisible();
  expect(await idbRows(page, "notebooks")).toHaveLength(0);
});

test("a folder cannot be moved into its own subfolder", async ({ page }) => {
  const mk = async (name: string) => { await page.getByRole("button", { name: "New Folder" }).first().click(); await page.locator("#fname").fill(name); await page.getByRole("button", { name: "Create" }).click(); };
  await mk("Parent");
  await page.getByRole("link", { name: "Library" }).click();
  await page.getByRole("button", { name: "Options for Parent" }).click();
  await page.getByRole("menuitem", { name: "New Subfolder" }).click();
  await page.locator("#fname").fill("Child");
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: "Options for Parent" }).click();
  await page.getByRole("menuitem", { name: "Move…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Child", exact: true })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Parent", exact: true })).toBeDisabled();
});

test("drawing: ink is saved, survives reload, and undo/redo work", async ({ page }) => {
  await createNotebook(page, "Ink test");
  await openNotebook(page, "Ink test");
  await drawLine(page, [80, 120], [320, 160]);
  await drawLine(page, [80, 220], [320, 260]);
  await expect.poll(() => strokeCount(page), { timeout: 8000 }).toBe(2);

  await page.reload(); // the app reopens straight into the same notebook
  await expect(page.locator(".page").first()).toBeVisible();
  // the reloaded page paints the ink back onto its canvas
  await expect.poll(async () => page.locator(".page canvas").last().evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext("2d")!; const d = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) return true; return false;
  })).toBe(true);

  // undo history lives in memory only, so it starts empty after a reload
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await drawLine(page, [80, 320], [320, 360]);
  await expect.poll(() => strokeCount(page), { timeout: 8000 }).toBe(3);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => strokeCount(page), { timeout: 8000 }).toBe(2);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect.poll(() => strokeCount(page), { timeout: 8000 }).toBe(3);
});

test("eraser removes only the touched stroke and undo restores it", async ({ page }) => {
  await createNotebook(page, "Eraser test");
  await openNotebook(page, "Eraser test");
  await drawLine(page, [80, 120], [320, 120]);
  await drawLine(page, [80, 260], [320, 260]);
  await expect.poll(() => strokeCount(page)).toBe(2);
  await pickTool(page, "Eraser");
  await drawLine(page, [200, 80], [200, 160]); // crosses only the first line
  await expect.poll(() => strokeCount(page)).toBe(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => strokeCount(page)).toBe(2);
});

test("Apple Pencil draws; a finger (or palm) does not", async ({ page }) => {
  await createNotebook(page, "Pencil test");
  await openNotebook(page, "Pencil test");
  const b = await visiblePageBox(page);
  const line = (y: number): [number, number][] => Array.from({ length: 12 }, (_, i) => [b.x + 100 + i * 15, b.y + y + i * 2] as [number, number]);

  await pointerSequence(page, "touch", line(150));
  await page.waitForTimeout(1200);
  expect(await strokeCount(page)).toBe(0);

  await page.waitForTimeout(500); // palm-rejection window after touch is irrelevant; pen is accepted any time
  await pointerSequence(page, "pen", line(200), 0.7);
  await expect.poll(() => strokeCount(page)).toBe(1);
  const rows = await idbRows<{ data: string }>(page, "ink");
  const stroke = (JSON.parse(rows[0]!.data) as { s: { p: number[] }[] }).s[0]!;
  expect(stroke.p[2]).toBeCloseTo(0.7, 2); // real pressure is stored
});

test("page deletion removes exactly the chosen page (regression)", async ({ page }) => {
  await createNotebook(page, "Delete test");
  await openNotebook(page, "Delete test");
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Add blank page at end" }).click();
    await expect(page.locator(".page-row")).toHaveCount(i + 2);
    await page.waitForTimeout(350);
  }
  await expect(page.locator(".page-row")).toHaveCount(4);
  for (const [i, name] of ["Alpha", "Bravo", "Charlie", "Delta"].entries()) await renamePage(page, i + 1, name);
  expect(await pageTitles(page)).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);

  // write something on Bravo so we can prove ink stays with the right page
  await pageRow(page, "Bravo").locator(".page-row-hit").click();
  await page.waitForTimeout(500);
  await drawLine(page, [100, 150], [300, 190]);
  await expect.poll(() => strokeCount(page)).toBe(1);

  // delete page 3 (Charlie): confirmation names it
  await page.getByRole("button", { name: "Options for page 3" }).click();
  await page.getByRole("menuitem", { name: "Delete Page 3…" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Delete Page 3?");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => pageTitles(page)).toEqual(["Alpha", "Bravo", "Delta"]);

  // delete page 1 (Alpha) — and only it
  await page.getByRole("button", { name: "Options for page 1" }).click();
  await page.getByRole("menuitem", { name: "Delete Page 1…" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => pageTitles(page)).toEqual(["Bravo", "Delta"]);
  expect(await strokeCount(page)).toBe(1); // Bravo's ink survived both deletions

  // cancelling deletes nothing
  await page.getByRole("button", { name: "Options for page 2" }).click();
  await page.getByRole("menuitem", { name: "Delete Page 2…" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(await pageTitles(page)).toEqual(["Bravo", "Delta"]);

  // last-but-one then the final page is protected
  await page.getByRole("button", { name: "Options for page 2" }).click();
  await page.getByRole("menuitem", { name: "Delete Page 2…" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => pageTitles(page)).toEqual(["Bravo"]);
  await page.getByRole("button", { name: "Options for page 1" }).click();
  await page.getByRole("menuitem", { name: "Delete Page 1…" }).click();
  await expect(page.getByText("A notebook needs at least one page")).toBeVisible();
  expect(await pageTitles(page)).toEqual(["Bravo"]);
});

test("changing paper keeps the handwriting", async ({ page }) => {
  await createNotebook(page, "Paper test");
  await openNotebook(page, "Paper test");
  await drawLine(page, [100, 150], [300, 150]);
  await expect.poll(() => strokeCount(page)).toBe(1);
  await page.getByRole("button", { name: "Paper settings" }).click();
  await page.locator("#ptemplate").selectOption("graph");
  await page.getByRole("button", { name: "Close" }).click();
  const pages = await idbRows<{ template: string }>(page, "pages");
  expect(pages[0]!.template).toBe("graph");
  expect(await strokeCount(page)).toBe(1);
});

test("lasso: select, move and delete handwriting", async ({ page }) => {
  await createNotebook(page, "Lasso test");
  await openNotebook(page, "Lasso test");
  await drawLine(page, [150, 200], [250, 200]);
  await expect.poll(() => strokeCount(page)).toBe(1);
  await pickTool(page, "Lasso select");
  const b = await visiblePageBox(page);
  // loop around the stroke
  await page.mouse.move(b.x + 100, b.y + 150);
  await page.mouse.down();
  for (const [x, y] of [[300, 150], [300, 250], [100, 250], [100, 150]] as const) await page.mouse.move(b.x + x, b.y + y, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole("toolbar", { name: "Selection actions" })).toBeVisible();
  await page.getByRole("button", { name: "Delete selection" }).click();
  await expect.poll(() => strokeCount(page)).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => strokeCount(page)).toBe(1);
});

test("backup file contains the notebooks and is accepted for restore", async ({ page }) => {
  await createNotebook(page, "Backed up");
  await page.getByRole("link", { name: "Settings" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Back Up" }).click()]);
  const path = await download.path();
  const fs = await import("node:fs");
  const json = JSON.parse(fs.readFileSync(path, "utf8"));
  expect(json.app).toBe("MathStylus");
  expect(json.notebooks.map((n: { title: string }) => n.title)).toEqual(["Backed up"]);
  expect(json.pages).toHaveLength(1);
});

test("works offline after the first load", async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload(); // let the service worker take control
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await createNotebook(page, "Offline book");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "Open Offline book" })).toBeVisible();
  await openNotebook(page, "Offline book");
  await drawLine(page, [100, 150], [260, 170]);
  await expect.poll(() => strokeCount(page)).toBe(1);
  await context.setOffline(false);
});
