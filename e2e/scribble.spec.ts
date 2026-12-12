import { expect, test, type Page } from "@playwright/test";
import { createNotebook, drawLine, openApp, openNotebook, strokeCount, visiblePageBox } from "./helpers";

async function fresh(page: Page, title: string, scribbleOff = false): Promise<void> {
  if (scribbleOff) {
    await page.addInitScript(() => {
      localStorage.setItem("mathstylus.settings", JSON.stringify({ state: { scribble: { enabled: false, mode: "auto", sensitivity: 1, minMovement: 50, autoGrouping: true } }, version: 1 }));
    });
  }
  await openApp(page);
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase("mathstylus"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.reload();
  await createNotebook(page, title);
  await openNotebook(page, title);
}

/** A "word": three vertical bars 14 px apart (close enough to group as one word). */
async function writeWord(page: Page, x: number, y = 120): Promise<void> {
  for (let i = 0; i < 3; i++) await drawLine(page, [x + i * 14, y], [x + i * 14, y + 34], 6);
}

/** Back-and-forth scribble with the mouse (acts as the pen on desktop). */
async function scribble(page: Page, x0: number, y0: number, x1: number, y1: number, passes = 8, steps = 6): Promise<void> {
  const b = await visiblePageBox(page);
  await page.mouse.move(b.x + x0, b.y + y0);
  await page.mouse.down();
  for (let k = 0; k < passes; k++) {
    const y = y0 + ((y1 - y0) * (k + 1)) / passes;
    const toX = k % 2 === 0 ? x1 : x0;
    await page.mouse.move(b.x + toX, b.y + y, { steps });
  }
  await page.mouse.up();
}

test("scribbling over a word erases that word only, and Undo brings it back", async ({ page }) => {
  await fresh(page, "Scribble");
  await writeWord(page, 100);
  await writeWord(page, 260);
  await expect.poll(() => strokeCount(page)).toBe(6);

  await scribble(page, 88, 108, 146, 162);
  await expect.poll(() => strokeCount(page)).toBe(3); // the first word is gone; the scribble itself is not kept
  await expect(page.locator(".toast")).toContainText("Erased 3 strokes");

  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => strokeCount(page)).toBe(6);
});

test("the Undo button also reverts a scribble erase", async ({ page }) => {
  await fresh(page, "Scribble undo");
  await writeWord(page, 100);
  await scribble(page, 88, 108, 146, 162);
  await expect.poll(() => strokeCount(page)).toBe(0);
  await page.locator('button[aria-label="Undo"]').click();
  await expect.poll(() => strokeCount(page)).toBe(3);
});

test("a small scribble over part of a word erases only the strokes it crosses", async ({ page }) => {
  await fresh(page, "Scribble part");
  await writeWord(page, 100);
  await scribble(page, 86, 108, 108, 162); // crosses only the first bar
  await expect.poll(() => strokeCount(page)).toBe(2);
});

test("a scribble over empty paper is kept as ordinary ink", async ({ page }) => {
  await fresh(page, "Scribble empty");
  await writeWord(page, 100);
  await scribble(page, 400, 300, 460, 360);
  await expect.poll(() => strokeCount(page)).toBe(4); // 3 bars + the scribble
});

test("with scribble-to-erase switched off, a scribble is just ink", async ({ page }) => {
  await fresh(page, "Scribble off", true);
  await writeWord(page, 100);
  await scribble(page, 88, 108, 146, 162);
  await expect.poll(() => strokeCount(page)).toBe(4);
});

test("normal handwriting-like strokes are never mistaken for a scribble", async ({ page }) => {
  await fresh(page, "Not a scribble");
  await writeWord(page, 100);
  // a long straight underline and a single big circle over the same word
  await drawLine(page, [90, 170], [160, 172], 14);
  const b = await visiblePageBox(page);
  await page.mouse.move(b.x + 190, b.y + 140);
  await page.mouse.down();
  for (let i = 0; i <= 24; i++) await page.mouse.move(b.x + 150 + 40 * Math.cos((i / 24) * 2 * Math.PI), b.y + 140 + 40 * Math.sin((i / 24) * 2 * Math.PI));
  await page.mouse.up();
  await expect.poll(() => strokeCount(page)).toBe(5);
});

test("the scribble setting can be toggled from the Pen options", async ({ page }) => {
  await fresh(page, "Scribble toggle");
  await page.getByRole("button", { name: "Pen", exact: true }).dblclick();
  const toggle = page.getByRole("switch", { name: "Scribble to erase" });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mathstylus.settings")!).state.scribble.enabled)).toBe(false);
});

test("a quick scribble with very few pen samples still erases the word", async ({ page }) => {
  await fresh(page, "Scribble quick");
  await writeWord(page, 100);
  await writeWord(page, 260);
  await expect.poll(() => strokeCount(page)).toBe(6);
  await scribble(page, 88, 108, 146, 162, 8, 1); // one sample per pass: coarse, like a fast hand
  await expect.poll(() => strokeCount(page)).toBe(3);
});

test("a loose looping scribble over a word erases it", async ({ page }) => {
  await fresh(page, "Scribble loops");
  await writeWord(page, 100);
  await writeWord(page, 260);
  const b = await visiblePageBox(page);
  await page.mouse.move(b.x + 114 + 44, b.y + 137);
  await page.mouse.down();
  for (let i = 1; i <= 120; i++) {
    const t = (i / 120) * 6 * Math.PI;
    await page.mouse.move(b.x + 114 + 44 * Math.cos(t), b.y + 137 + 28 * Math.sin(t));
  }
  await page.mouse.up();
  await expect.poll(() => strokeCount(page)).toBe(3);
});

test("a scribble that lands beside writing without touching it is kept as ink and says so", async ({ page }) => {
  await fresh(page, "Scribble near miss");
  await writeWord(page, 100);
  await scribble(page, 134, 108, 172, 162); // right next to the last bar, not on it
  await expect(page.locator(".toast")).toContainText("didn’t touch any writing");
  await expect.poll(() => strokeCount(page)).toBe(4); // 3 bars + the scribble kept as ink
});

test("diagnostics explain what a scribble did", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("mathstylus.settings", JSON.stringify({ state: { showDiagnostics: true }, version: 1 }));
  });
  await fresh(page, "Scribble log");
  await writeWord(page, 100);
  await scribble(page, 88, 108, 146, 162);
  await expect(page.getByRole("log", { name: "Input diagnostics" })).toContainText("sweeps) erased 3");
});
