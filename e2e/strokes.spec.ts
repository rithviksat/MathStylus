import { expect, test, type Page } from "@playwright/test";
import { createNotebook, openApp, openNotebook, strokeCount } from "./helpers";

/**
 * Regression tests for "some strokes don't write": a lost pointer-up used to leave a stroke marked active, which
 * made the NEXT pen stroke silently ignored. Pen strokes must never be lost.
 */

async function fresh(page: Page, title: string, settings: Record<string, unknown> = {}): Promise<void> {
  if (Object.keys(settings).length) {
    await page.addInitScript((p) => {
      const defaults = { appearance: "system", accent: "#3B5BDB", sort: "modified", defaultTemplate: "lined", fingerDraws: false, palmRejection: "standard", showDiagnostics: false };
      localStorage.setItem("mathstylus.settings", JSON.stringify({ state: { ...defaults, ...p }, version: 1 }));
    }, settings);
  }
  await openApp(page);
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase("mathstylus"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.reload();
  await createNotebook(page, title);
  await openNotebook(page, title);
}

interface Ev { type: "down" | "move" | "up" | "cancel"; id: number; x: number; y: number; kind?: "pen" | "touch" }

/** Synthetic pointer events in viewport-relative coordinates. */
async function fire(page: Page, events: Ev[]): Promise<void> {
  await page.evaluate((evs) => {
    const host = document.querySelector(".viewport") as HTMLElement;
    const r = host.getBoundingClientRect();
    for (const e of evs) {
      const kind = e.kind ?? "pen";
      const type = e.type === "cancel" ? "pointercancel" : `pointer${e.type}`;
      host.dispatchEvent(new PointerEvent(type, {
        pointerId: e.id, pointerType: kind, isPrimary: true, bubbles: true, cancelable: true,
        clientX: r.left + e.x, clientY: r.top + e.y, pressure: e.type === "up" || e.type === "cancel" ? 0 : 0.6,
        button: 0, buttons: e.type === "up" || e.type === "cancel" ? 0 : 1, width: kind === "pen" ? 1 : 60, height: kind === "pen" ? 1 : 60
      }));
    }
  }, events);
}

const line = (id: number, x: number, y: number, finish: "up" | "cancel" | "none" = "up"): Ev[] => [
  { type: "down", id, x, y },
  ...[1, 2, 3, 4, 5, 6].map((i) => ({ type: "move" as const, id, x: x + i * 14, y: y + i * 2 })),
  ...(finish === "none" ? [] : [{ type: finish, id, x: x + 90, y: y + 12 } as Ev])
];

test("a lost pointer-up no longer swallows the next stroke", async ({ page }) => {
  await fresh(page, "Lost up");
  await fire(page, line(11, 120, 150, "none")); // lift-off never arrives
  await fire(page, line(12, 120, 250)); // next stroke, new pointer id
  await expect.poll(() => strokeCount(page)).toBe(2); // before the fix: 0 or 1
});

test("the same pointer id reused after a lost pointer-up also works", async ({ page }) => {
  await fresh(page, "Same id");
  await fire(page, line(11, 120, 150, "none"));
  await fire(page, line(11, 120, 250));
  await expect.poll(() => strokeCount(page)).toBe(2);
});

test("a browser pointercancel keeps what was drawn instead of discarding the stroke", async ({ page }) => {
  await fresh(page, "Cancel");
  await fire(page, line(11, 120, 150, "cancel"));
  await expect.poll(() => strokeCount(page)).toBe(1);
  await fire(page, line(11, 120, 250)); // and the next one is fine
  await expect.poll(() => strokeCount(page)).toBe(2);
});

test("forty quick short strokes are all saved", async ({ page }) => {
  await fresh(page, "Rapid");
  const evs: Ev[] = [];
  for (let i = 0; i < 40; i++) {
    const x = 60 + (i % 10) * 32, y = 120 + Math.floor(i / 10) * 46;
    evs.push({ type: "down", id: 11, x, y }, { type: "move", id: 11, x: x + 8, y: y + 10 }, { type: "move", id: 11, x: x + 12, y: y + 22 }, { type: "up", id: 11, x: x + 12, y: y + 24 });
  }
  await fire(page, evs);
  await expect.poll(() => strokeCount(page)).toBe(40);
});

test("a stroke that starts in the gap between two pages still writes", async ({ page }) => {
  await fresh(page, "Gap");
  await page.getByRole("button", { name: "Add blank page at end" }).click();
  await expect(page.locator(".page")).toHaveCount(2);
  // bring the boundary between the two pages into view
  const p1 = (await page.locator(".page").nth(0).boundingBox())!;
  const p2 = (await page.locator(".page").nth(1).boundingBox())!;
  const vp = (await page.locator(".viewport").boundingBox())!;
  await page.mouse.move(vp.x + vp.width / 2, vp.y + 300);
  await page.mouse.wheel(0, Math.max(0, p1.y + p1.height - vp.y - 300));
  await page.waitForTimeout(300);
  const q1 = (await page.locator(".page").nth(0).boundingBox())!;
  const q2 = (await page.locator(".page").nth(1).boundingBox())!;
  const gapY = (q1.y + q1.height + q2.y) / 2 - vp.y;
  expect(q2.y - (q1.y + q1.height)).toBeGreaterThan(8); // really a gap
  await fire(page, line(11, 200, gapY));
  await expect.poll(() => strokeCount(page)).toBe(1);
  void p2;
});

test("a finger touch during a pen stroke never discards the stroke (palm rejection off)", async ({ page }) => {
  await fresh(page, "Touch during pen", { palmRejection: "off" });
  await fire(page, [
    { type: "down", id: 11, x: 120, y: 150 },
    { type: "move", id: 11, x: 150, y: 160 },
    { type: "down", id: 21, x: 400, y: 300, kind: "touch" },
    { type: "down", id: 22, x: 450, y: 320, kind: "touch" },
    { type: "move", id: 11, x: 200, y: 170 },
    { type: "move", id: 11, x: 250, y: 175 },
    { type: "up", id: 21, x: 400, y: 300, kind: "touch" },
    { type: "up", id: 22, x: 450, y: 320, kind: "touch" },
    { type: "up", id: 11, x: 260, y: 176 }
  ]);
  await expect.poll(() => strokeCount(page)).toBe(1);
});

test("diagnostics show when a stale stroke was recovered", async ({ page }) => {
  await fresh(page, "Recovered log", { showDiagnostics: true });
  await fire(page, line(11, 120, 150, "none"));
  await fire(page, line(12, 120, 250));
  await expect(page.getByRole("log", { name: "Input diagnostics" })).toContainText("recovered stale stroke");
});
