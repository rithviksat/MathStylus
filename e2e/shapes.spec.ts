import { expect, test, type Page } from "@playwright/test";
import { createNotebook, idbRows, openApp, openNotebook, strokeCount, visiblePageBox } from "./helpers";

async function fresh(page: Page, title: string): Promise<void> {
  await openApp(page);
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase("mathstylus"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.reload();
  await createNotebook(page, title);
  await openNotebook(page, title);
}

type WireStroke = { p: number[]; f?: number };
async function strokes(page: Page): Promise<WireStroke[]> {
  const rows = await idbRows<{ data: string }>(page, "ink");
  return rows.flatMap((r) => (JSON.parse(r.data) as { s: WireStroke[] }).s);
}

async function dragShape(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const box = await visiblePageBox(page);
  await page.mouse.move(box.x + a[0], box.y + a[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + (a[0] + b[0]) / 2, box.y + (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(box.x + b[0], box.y + b[1], { steps: 4 });
  await page.mouse.up();
}

test("shapes tool draws exact shapes, with kinds chosen in its options", async ({ page }) => {
  await fresh(page, "Shapes");
  await page.getByRole("button", { name: "Shapes", exact: true }).dblclick();
  const specs = page.getByRole("dialog", { name: "Shapes options" });
  await expect(specs).toBeVisible();
  await specs.getByRole("radio", { name: "Straight line" }).click();
  await page.keyboard.press("Escape");
  await dragShape(page, [100, 150], [300, 150]);
  await expect.poll(() => strokeCount(page)).toBe(1);
  const line = (await strokes(page))[0]!;
  expect(line.f).toBe(1); // exact geometry
  const ys = line.p.filter((_, i) => i % 3 === 1);
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.2); // perfectly horizontal

  await page.getByRole("button", { name: "Shapes", exact: true }).dblclick();
  await page.getByRole("radio", { name: "Arrow" }).click();
  await page.keyboard.press("Escape");
  await dragShape(page, [100, 250], [300, 300]);
  await expect.poll(() => strokeCount(page)).toBe(3); // shaft + head
  await page.locator('button[aria-label="Undo"]').click();
  await expect.poll(() => strokeCount(page)).toBe(1); // both parts undone together

  await page.getByRole("button", { name: "Shapes", exact: true }).dblclick();
  await page.getByRole("radio", { name: "Ellipse / circle" }).click();
  await page.keyboard.press("Escape");
  await dragShape(page, [150, 350], [250, 430]);
  await expect.poll(() => strokeCount(page)).toBe(2);
});

test("holding the pen still at the end of a rough circle snaps it to a clean ellipse", async ({ page }) => {
  await fresh(page, "Snap");
  const b = await visiblePageBox(page);
  const cx = b.x + 300, cy = b.y + 250;
  await page.mouse.move(cx + 80, cy);
  await page.mouse.down();
  for (let i = 1; i <= 36; i++) {
    const t = (i / 36) * 2 * Math.PI;
    await page.mouse.move(cx + 80 * Math.cos(t) + Math.sin(i * 7) * 2.5, cy + 70 * Math.sin(t) + Math.cos(i * 5) * 2.5);
  }
  await page.waitForTimeout(750); // hold still
  await page.mouse.up();
  await expect.poll(() => strokeCount(page)).toBe(1);
  expect((await strokes(page))[0]!.f).toBe(1); // replaced by an exact shape
  await expect(page.locator(".toast")).toContainText("Snapped to ellipse");
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => strokeCount(page)).toBe(0);
});

test("without holding still the circle stays hand-drawn", async ({ page }) => {
  await fresh(page, "No snap");
  const b = await visiblePageBox(page);
  const cx = b.x + 300, cy = b.y + 250;
  await page.mouse.move(cx + 80, cy);
  await page.mouse.down();
  for (let i = 1; i <= 36; i++) { const t = (i / 36) * 2 * Math.PI; await page.mouse.move(cx + 80 * Math.cos(t), cy + 70 * Math.sin(t)); }
  await page.mouse.up();
  await expect.poll(() => strokeCount(page)).toBe(1);
  expect((await strokes(page))[0]!.f).toBeUndefined();
});

test("the ruler straightens a pen stroke drawn along its edge", async ({ page }) => {
  await fresh(page, "Ruler");
  await page.getByRole("button", { name: "Ruler", exact: true }).click();
  const ruler = page.getByRole("img", { name: /Ruler at/ });
  await expect(ruler).toBeVisible();
  const r = (await ruler.boundingBox())!; // horizontal ruler: top edge is the rectangle's top
  const vp = (await page.locator(".viewport").boundingBox())!;
  const y = r.y + 4; // a few px inside the top edge
  await page.mouse.move(r.x + 100, y + 6);
  await page.mouse.down();
  await page.mouse.move(r.x + 200, y - 5, { steps: 5 }); // wobbles
  await page.mouse.move(r.x + 320, y + 8, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => strokeCount(page)).toBe(1);
  const s = (await strokes(page))[0]!;
  const ys = s.p.filter((_, i) => i % 3 === 1);
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.3); // dead straight despite the wobble
  expect(vp.width).toBeGreaterThan(0);
});

test("the ruler can be moved and hidden", async ({ page }) => {
  await fresh(page, "Ruler move");
  await page.getByRole("button", { name: "Ruler", exact: true }).click();
  const ruler = page.getByRole("img", { name: /Ruler at/ });
  const before = (await ruler.boundingBox())!;
  const knob = (await page.getByRole("button", { name: "Move ruler" }).boundingBox())!;
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
  await page.mouse.down();
  await page.mouse.move(knob.x + knob.width / 2 + 60, knob.y + knob.height / 2 + 80, { steps: 6 });
  await page.mouse.up();
  const after = (await ruler.boundingBox())!;
  expect(after.y).toBeGreaterThan(before.y + 50);
  await page.getByRole("button", { name: "Ruler", exact: true }).click();
  await expect(ruler).toHaveCount(0);
});
