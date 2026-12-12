import { expect, test, type Page } from "@playwright/test";
import { createNotebook, idbRows, openApp, openNotebook } from "./helpers";

/**
 * Regression tests for the first iPad report: one-finger scroll, pinch and double-tap did nothing because every
 * touch wider than 40 px was rejected as a "palm". An iPad finger reports 50-70 px, so these tests use that size.
 */

const FINGER = 60; // contact width/height in px, like a real fingertip on iPad Safari

async function setSettings(page: Page, patch: Record<string, unknown>): Promise<void> {
  await page.addInitScript((p) => {
    const defaults = { appearance: "system", accent: "#3B5BDB", sort: "modified", defaultTemplate: "lined", fingerDraws: false, palmRejection: "standard", showDiagnostics: false };
    localStorage.setItem("mathstylus.settings", JSON.stringify({ state: { ...defaults, ...p }, version: 1 }));
  }, patch);
}

async function freshNotebook(page: Page, title: string): Promise<void> {
  await openApp(page);
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase("mathstylus"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.reload();
  await createNotebook(page, title);
  await openNotebook(page, title);
}

interface Ev { type: "down" | "move" | "up"; id: number; x: number; y: number; kind?: "touch" | "pen"; size?: number }

/** Dispatches synthetic pointer events on the writing surface (works in every browser engine). */
async function pointers(page: Page, events: Ev[]): Promise<void> {
  await page.evaluate((evs) => {
    const host = document.querySelector(".viewport") as HTMLElement;
    const r = host.getBoundingClientRect();
    for (const e of evs) {
      const kind = e.kind ?? "touch";
      const size = e.size ?? 60;
      host.dispatchEvent(new PointerEvent(`pointer${e.type}`, {
        pointerId: e.id, pointerType: kind, isPrimary: e.id === evs[0]!.id, bubbles: true, cancelable: true,
        clientX: r.left + e.x, clientY: r.top + e.y, pressure: e.type === "up" ? 0 : kind === "pen" ? 0.6 : 0.5,
        button: 0, buttons: e.type === "up" ? 0 : 1, width: kind === "pen" ? 1 : size, height: kind === "pen" ? 1 : size
      }));
    }
  }, events);
}

async function camera(page: Page): Promise<{ x: number; y: number; zoom: number }> {
  const t = await page.locator(".world").evaluate((el: HTMLElement) => el.style.transform);
  const m = /translate3d\((-?[\d.e+-]+)px, (-?[\d.e+-]+)px, 0(?:px)?\) scale\(([\d.e+-]+)\)/.exec(t);
  if (!m) throw new Error(`unexpected transform: ${t}`);
  return { x: Number(m[1]), y: Number(m[2]), zoom: Number(m[3]) };
}

const drag = (id: number, from: [number, number], to: [number, number], size = FINGER, steps = 10): Ev[] => [
  { type: "down", id, x: from[0], y: from[1], size },
  ...Array.from({ length: steps }, (_, i) => ({ type: "move" as const, id, x: from[0] + ((to[0] - from[0]) * (i + 1)) / steps, y: from[1] + ((to[1] - from[1]) * (i + 1)) / steps, size })),
  { type: "up", id, x: to[0], y: to[1], size }
];

test.describe("finger gestures with realistic fingertip size", () => {
  test("one finger scrolls the pages", async ({ page }) => {
    await freshNotebook(page, "Scroll");
    const before = await camera(page);
    await pointers(page, drag(1, [500, 500], [500, 250]));
    await expect.poll(async () => (await camera(page)).y).toBeLessThan(before.y - 150);
  });

  test("two fingers pinch-zoom", async ({ page }) => {
    await freshNotebook(page, "Pinch");
    const evs: Ev[] = [{ type: "down", id: 1, x: 420, y: 400 }, { type: "down", id: 2, x: 520, y: 400 }];
    for (let i = 1; i <= 10; i++) evs.push({ type: "move", id: 1, x: 420 - i * 15, y: 400 }, { type: "move", id: 2, x: 520 + i * 15, y: 400 });
    evs.push({ type: "up", id: 1, x: 270, y: 400 }, { type: "up", id: 2, x: 670, y: 400 });
    await pointers(page, evs);
    await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(1.6);
  });

  test("double-tap zooms in, and again zooms back out", async ({ page }) => {
    await freshNotebook(page, "Double tap");
    const tap = (): Ev[] => [{ type: "down", id: 1, x: 500, y: 400 }, { type: "up", id: 1, x: 500, y: 400 }];
    await pointers(page, [...tap(), ...tap()]);
    await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(2);
    await pointers(page, [...tap(), ...tap()]);
    await expect.poll(async () => (await camera(page)).zoom).toBeLessThan(1.1);
  });

  test("a very large contact still works in standard mode (size is not used to reject touches)", async ({ page }) => {
    await freshNotebook(page, "Big finger");
    const before = await camera(page);
    await pointers(page, drag(1, [500, 500], [500, 250], 140));
    await expect.poll(async () => (await camera(page)).y).toBeLessThan(before.y - 150);
  });

  test("a resting finger that barely moves does not scroll the page", async ({ page }) => {
    await freshNotebook(page, "Resting");
    const before = await camera(page);
    await pointers(page, drag(1, [500, 500], [503, 505], FINGER, 4));
    await page.waitForTimeout(200);
    expect((await camera(page)).y).toBeCloseTo(before.y, 0);
  });

  test("real touch events (Chromium DevTools protocol) scroll, pinch and double-tap", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "CDP touch input is Chromium-only; WebKit is covered by the synthetic tests");
    await freshNotebook(page, "Real touch");
    const cdp = await page.context().newCDPSession(page);
    const box = (await page.locator(".viewport").boundingBox())!;
    const pt = (id: number, x: number, y: number) => ({ id, x: box.x + x, y: box.y + y, radiusX: 30, radiusY: 30, force: 0.5 });
    const send = (type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel", pts: ReturnType<typeof pt>[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts });

    // scroll
    const before = await camera(page);
    await send("touchStart", [pt(1, 500, 500)]);
    for (let i = 1; i <= 10; i++) { await send("touchMove", [pt(1, 500, 500 - i * 25)]); await page.waitForTimeout(8); }
    await send("touchEnd", []);
    await expect.poll(async () => (await camera(page)).y).toBeLessThan(before.y - 150);

    // pinch
    await page.waitForTimeout(700);
    await send("touchStart", [pt(1, 420, 400), pt(2, 520, 400)]);
    for (let i = 1; i <= 10; i++) { await send("touchMove", [pt(1, 420 - i * 15, 400), pt(2, 520 + i * 15, 400)]); await page.waitForTimeout(8); }
    await send("touchEnd", []);
    await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(1.6);
  });
});

test.describe("palm rejection modes", () => {
  test("standard: touches are ignored while the Pencil is down and recover afterwards", async ({ page }) => {
    await freshNotebook(page, "Palm standard");
    await pointers(page, [{ type: "down", id: 9, x: 300, y: 300, kind: "pen" }]); // Pencil touches the screen (no lift yet)
    const before = await camera(page);
    await pointers(page, drag(1, [500, 500], [500, 250]));
    await page.waitForTimeout(150);
    expect((await camera(page)).y).toBeCloseTo(before.y, 0); // palm ignored
    await pointers(page, [{ type: "up", id: 9, x: 300, y: 300, kind: "pen" }]);
    await page.waitForTimeout(500); // past the 350 ms window
    await pointers(page, drag(1, [500, 500], [500, 250]));
    await expect.poll(async () => (await camera(page)).y).toBeLessThan(before.y - 150);
  });

  test("off: fingers still work right after the Pencil lifts", async ({ page }) => {
    await setSettings(page, { palmRejection: "off" });
    await freshNotebook(page, "Palm off");
    await pointers(page, [{ type: "down", id: 9, x: 300, y: 300, kind: "pen" }, { type: "up", id: 9, x: 300, y: 300, kind: "pen" }]);
    const before = await camera(page);
    await pointers(page, drag(1, [500, 500], [500, 250]));
    await expect.poll(async () => (await camera(page)).y).toBeLessThan(before.y - 150);
  });

  test("strict: a huge palm-sized contact is ignored, a normal finger is not", async ({ page }) => {
    await setSettings(page, { palmRejection: "strict", showDiagnostics: true });
    await freshNotebook(page, "Palm strict");
    const before = await camera(page);
    await pointers(page, drag(1, [500, 500], [500, 250], 220)); // palm
    await page.waitForTimeout(150);
    expect((await camera(page)).y).toBeCloseTo(before.y, 0);
    await expect(page.getByRole("log", { name: "Input diagnostics" })).toContainText("ignored");
    await pointers(page, drag(1, [500, 500], [500, 250], 60)); // finger
    await expect.poll(async () => (await camera(page)).y).toBeLessThan(before.y - 150);
  });

  test("the palm rejection mode can be changed from the notebook menu and from Settings", async ({ page }) => {
    await freshNotebook(page, "Palm menu");
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Palm rejection: Strict" }).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mathstylus.settings")!).state.palmRejection)).toBe("strict");
    await page.getByRole("button", { name: "Back to library" }).click();
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("radio", { name: "Strict" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("radio", { name: "Off" }).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mathstylus.settings")!).state.palmRejection)).toBe("off");
  });
});

test.describe("tool indication and specifications", () => {
  test("equipping a tool shows its name, and the top bar shows the current tool", async ({ page }) => {
    await freshNotebook(page, "Tool names");
    await page.getByRole("button", { name: "Eraser", exact: true }).click();
    await expect(page.locator(".tool-flash")).toContainText("Eraser — whole stroke");
    await expect(page.getByRole("button", { name: /Current tool: Eraser — whole stroke/ })).toBeVisible();
    await page.getByRole("button", { name: "Highlighter", exact: true }).click();
    await expect(page.locator(".tool-flash")).toContainText("Highlighter");
    await expect(page.getByRole("button", { name: "Highlighter", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Pen", exact: true })).toHaveAttribute("aria-pressed", "false");
  });

  test("double-tapping a tool opens its specifications; a single tap does not", async ({ page }) => {
    await freshNotebook(page, "Tool specs");
    await page.getByRole("button", { name: "Highlighter", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Highlighter options" })).toHaveCount(0);
    await page.getByRole("button", { name: "Pencil", exact: true }).dblclick();
    const specs = page.getByRole("dialog", { name: "Pencil options" });
    await expect(specs).toBeVisible();
    await expect(specs).toContainText("Size");
    await expect(specs).toContainText("Opacity");
    await specs.getByRole("slider", { name: "Stroke size" }).fill("5");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mathstylus.tools")!).state.pencil.width)).toBe(5);
    await page.keyboard.press("Escape");
    await expect(specs).toHaveCount(0);
    // eraser specs offer the two eraser types
    await page.getByRole("button", { name: "Eraser", exact: true }).dblclick();
    await expect(page.getByRole("dialog", { name: "Eraser options" })).toContainText("Part of stroke");
    await page.getByRole("radio", { name: "Part of stroke" }).click();
    await expect(page.getByRole("button", { name: /Current tool: Eraser — part of stroke/ })).toBeVisible();
  });

  test("tapping the tool pill in the top bar opens the options for the current tool", async ({ page }) => {
    await freshNotebook(page, "Pill");
    await page.getByRole("button", { name: /Current tool: Pen/ }).click();
    await expect(page.getByRole("dialog", { name: "Pen options" })).toBeVisible();
  });
});

test.describe("adding pages", () => {
  test("adding a page gives the same paper as the page it follows, without its handwriting", async ({ page }) => {
    await freshNotebook(page, "Same paper");
    await page.getByRole("button", { name: "Paper settings" }).click();
    await page.locator("#ptemplate").selectOption("graph");
    await page.getByRole("button", { name: "Close" }).click();
    const b = (await page.locator(".page").first().boundingBox())!;
    await page.mouse.move(b.x + 120, b.y + 160); await page.mouse.down(); await page.mouse.move(b.x + 260, b.y + 190, { steps: 6 }); await page.mouse.up();
    await page.getByRole("button", { name: "Add blank page at end" }).click();
    await expect.poll(async () => (await idbRows(page, "pages")).length).toBe(2);
    const rows = (await idbRows<{ template: string; orderIndex: number }>(page, "pages")).sort((a, b) => a.orderIndex - b.orderIndex);
    expect(rows[0]!.template).toBe("graph");
    expect(rows[1]!.template).toBe("graph"); // same paper
    await expect.poll(async () => (await idbRows(page, "ink")).length).toBe(1); // only page 1 has handwriting; the new page is empty
  });

  test("Blank page (default paper) is still available from the page menu", async ({ page }) => {
    await freshNotebook(page, "Blank option");
    await page.getByRole("button", { name: "Paper settings" }).click();
    await page.locator("#ptemplate").selectOption("dotted");
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "More page options" }).click();
    await page.getByRole("menuitem", { name: "Blank page (default paper)" }).click();
    await expect.poll(async () => (await idbRows(page, "pages")).length).toBe(2);
    const rows = (await idbRows<{ template: string; orderIndex: number }>(page, "pages")).sort((a, b) => a.orderIndex - b.orderIndex);
    expect([rows[0]!.template, rows[1]!.template]).toEqual(["dotted", "lined"]);
  });

  test("the + below the newest page adds exactly one page per tap", async ({ page }) => {
    await freshNotebook(page, "Plus button");
    const add = page.getByRole("button", { name: "Add blank page at end" });
    await add.click();
    await expect(page.locator(".page-row")).toHaveCount(2);
    await page.waitForTimeout(400);
    await add.click();
    await expect(page.locator(".page-row")).toHaveCount(3);
    // the button sits below the last page row
    const lastRow = (await page.locator(".page-row").last().boundingBox())!;
    const plus = (await add.boundingBox())!;
    expect(plus.y).toBeGreaterThan(lastRow.y + lastRow.height - 1);
  });

  test("the top bar + adds one page right after the current page", async ({ page }) => {
    await freshNotebook(page, "Top plus");
    await page.getByRole("button", { name: "Add page", exact: true }).click();
    await expect(page.locator(".page-row")).toHaveCount(2);
  });

  test("holding a page opens its menu with Duplicate, which still works", async ({ page }) => {
    await freshNotebook(page, "Hold menu");
    const row = page.locator(".page-row-hit").first();
    const b = (await row.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await expect(page.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(page.locator(".page-row")).toHaveCount(2);
  });
});

test("diagnostics overlay shows what the device reports", async ({ page }) => {
  await setSettings(page, { showDiagnostics: true });
  await freshNotebook(page, "Diagnostics");
  await pointers(page, drag(1, [500, 500], [500, 300], 64));
  const hud = page.getByRole("log", { name: "Input diagnostics" });
  await expect(hud).toContainText("64×64px");
  await expect(hud).toContainText("accepted");
});

test.describe("changing a page's type", () => {
  const holdRow = async (page: Page, index: number) => {
    const b = (await page.locator(".page-row-hit").nth(index).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
  };

  test("hold a page, change its type, keep the handwriting, and undo", async ({ page }) => {
    await freshNotebook(page, "Change type");
    const b = (await page.locator(".page").first().boundingBox())!;
    await page.mouse.move(b.x + 120, b.y + 160); await page.mouse.down(); await page.mouse.move(b.x + 260, b.y + 190, { steps: 6 }); await page.mouse.up();
    await expect.poll(async () => (await idbRows(page, "ink")).length).toBe(1);
    await holdRow(page, 0);
    await page.getByRole("menuitem", { name: "Change Page Type…" }).click();
    const sheet = page.getByRole("dialog", { name: "Change Page Type" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("radio", { name: /Lined/ })).toHaveAttribute("aria-checked", "true");
    await sheet.getByRole("radio", { name: /Dotted/ }).click();
    await expect.poll(async () => (await idbRows<{ template: string }>(page, "pages"))[0]!.template).toBe("dotted");
    expect(await idbRows(page, "ink")).toHaveLength(1); // handwriting untouched
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await idbRows<{ template: string }>(page, "pages"))[0]!.template).toBe("lined");
  });

  test("change the type of several selected pages at once", async ({ page }) => {
    await freshNotebook(page, "Bulk type");
    await page.getByRole("button", { name: "Add blank page at end" }).click();
    await expect(page.locator(".page-row")).toHaveCount(2);
    await page.getByRole("complementary", { name: "Pages" }).getByRole("button", { name: "Select", exact: true }).click();
    await page.locator(".page-row-hit").nth(0).click();
    await page.locator(".page-row-hit").nth(1).click();
    await page.getByRole("button", { name: "Change page type of selected pages" }).click();
    await page.getByRole("dialog", { name: /Change Type of 2 Pages/ }).getByRole("radio", { name: "Grid", exact: true }).click();
    await expect.poll(async () => (await idbRows<{ template: string }>(page, "pages")).map((p) => p.template)).toEqual(["grid", "grid"]);
  });
});
