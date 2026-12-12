import { expect, test, type Page } from "@playwright/test";
import { createNotebook, idbRows, openApp, openNotebook, strokeCount, visiblePageBox } from "./helpers";

async function fresh(page: Page, title: string, stabilization?: number): Promise<void> {
  if (stabilization !== undefined) {
    await page.addInitScript((s) => {
      const defaults = { appearance: "system", accent: "#3B5BDB", sort: "modified", defaultTemplate: "lined", fingerDraws: false, palmRejection: "standard", showDiagnostics: false, holdToSnap: false };
      localStorage.setItem("mathstylus.settings", JSON.stringify({ state: { ...defaults, stabilization: s }, version: 1 }));
    }, stabilization);
  }
  await openApp(page);
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase("mathstylus"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.reload();
  await createNotebook(page, title);
  await openNotebook(page, title);
}

/** A slow horizontal line drawn with hand-jitter (deterministic), like a shaky Pencil. */
async function drawShaky(page: Page): Promise<void> {
  const b = await visiblePageBox(page);
  await page.mouse.move(b.x + 100, b.y + 200);
  await page.mouse.down();
  for (let i = 1; i <= 140; i++) {
    const jx = Math.sin(i * 12.9898) * 1.2, jy = (Math.sin(i * 78.233) * 0.6 + Math.sin(i * 3.7) * 0.4) * 3.2;
    await page.mouse.move(b.x + 100 + i * 2.2 + jx, b.y + 200 + jy);
  }
  await page.mouse.up();
}

async function roughness(page: Page): Promise<number> {
  const rows = await idbRows<{ data: string }>(page, "ink");
  const s = (JSON.parse(rows[0]!.data) as { s: { p: number[] }[] }).s[0]!;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i + 2 < s.p.length; i += 3) pts.push({ x: s.p[i]!, y: s.p[i + 1]! });
  let sum = 0;
  for (let i = 1; i < pts.length - 1; i++) sum += Math.hypot(pts[i + 1]!.x - 2 * pts[i]!.x + pts[i - 1]!.x, pts[i + 1]!.y - 2 * pts[i]!.y + pts[i - 1]!.y);
  return sum / Math.max(1, pts.length - 2);
}

async function measure(page: Page, title: string, stabilization: number): Promise<number> {
  await fresh(page, title, stabilization);
  await drawShaky(page);
  await expect.poll(() => strokeCount(page)).toBe(1);
  return roughness(page);
}

test("smoothing makes a shaky line clearly smoother, and 0 leaves it untouched", async ({ page }) => {
  const off = await measure(page, "Smooth off", 0);
  const normal = await measure(page, "Smooth default", 0.5);
  const strong = await measure(page, "Smooth strong", 1);
  expect(normal).toBeLessThan(off * 0.75); // at least 25 % less bumpy
  expect(strong).toBeLessThan(normal);
});

test("a smoothed stroke still starts and ends where the pen did", async ({ page }) => {
  await fresh(page, "Ends", 0.8);
  await drawShaky(page);
  await expect.poll(() => strokeCount(page)).toBe(1);
  const rows = await idbRows<{ data: string }>(page, "ink");
  const p = (JSON.parse(rows[0]!.data) as { s: { p: number[] }[] }).s[0]!.p;
  const first = { x: p[0]!, y: p[1]! }, last = { x: p[p.length - 3]!, y: p[p.length - 2]! };
  // 140 samples * 2.2 px = 308 px of travel (in screen px); page units are smaller by the page scale (~1.4), so ~220 units
  expect(last.x - first.x).toBeGreaterThan(190);
  expect(last.x - first.x).toBeLessThan(250);
});

test("the smoothing slider is in the pen options and is saved", async ({ page }) => {
  await fresh(page, "Slider");
  await page.getByRole("toolbar", { name: "Drawing tools" }).getByRole("button", { name: "Pen", exact: true }).dblclick();
  const slider = page.getByRole("slider", { name: "Stroke smoothing" });
  await expect(slider).toBeVisible();
  await slider.fill("0.8");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mathstylus.settings")!).state.stabilization)).toBe(0.8);
});
