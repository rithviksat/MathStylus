import { expect, type Locator, type Page } from "@playwright/test";

export async function openApp(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export async function createNotebook(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: "New Notebook" }).first().click();
  await page.locator("#ntitle").fill(title);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: `Open ${title}` })).toBeVisible();
}

export async function openNotebook(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: `Open ${title}` }).first().click();
  await expect(page.locator(".viewport")).toBeVisible();
  await expect(page.locator(".page").first()).toBeVisible();
}

/** Reads rows straight out of IndexedDB, exactly what a reload would see. */
export async function idbRows<T = unknown>(page: Page, store: "ink" | "pages" | "notebooks" | "folders"): Promise<T[]> {
  return page.evaluate(
    (s) =>
      new Promise<unknown[]>((resolve, reject) => {
        const req = indexedDB.open("mathstylus");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const all = db.transaction(s).objectStore(s).getAll();
          all.onsuccess = () => { db.close(); resolve(all.result); };
          all.onerror = () => reject(all.error);
        };
      }),
    store
  ) as Promise<T[]>;
}

export async function strokeCount(page: Page): Promise<number> {
  const rows = await idbRows<{ data: string }>(page, "ink");
  return rows.reduce((n, r) => n + ((JSON.parse(r.data) as { s?: unknown[] }).s?.length ?? 0), 0);
}

export async function pageTitles(page: Page): Promise<string[]> {
  const rows = await idbRows<{ title: string; orderIndex: number }>(page, "pages");
  return rows.sort((a, b) => a.orderIndex - b.orderIndex).map((r) => r.title);
}

/** The first mounted page that is fully inside the viewport; draws with the mouse (acts as a pen on desktop). */
export async function visiblePageBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const vp = (await page.locator(".viewport").boundingBox())!;
  const pages = page.locator(".page");
  const n = await pages.count();
  for (let i = 0; i < n; i++) {
    const b = await pages.nth(i).boundingBox();
    if (b && b.y >= vp.y - 1 && b.y + 200 < vp.y + vp.height) return b;
  }
  throw new Error("No visible page");
}

export async function drawLine(page: Page, from: [number, number], to: [number, number], steps = 14): Promise<void> {
  const b = await visiblePageBox(page);
  await page.mouse.move(b.x + from[0], b.y + from[1]);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(b.x + from[0] + ((to[0] - from[0]) * i) / steps, b.y + from[1] + ((to[1] - from[1]) * i) / steps);
  }
  await page.mouse.up();
}

export async function pickTool(page: Page, label: string): Promise<void> {
  await page.getByRole("button", { name: label, exact: true }).click();
}

export async function renamePage(page: Page, index: number, name: string): Promise<void> {
  await page.getByRole("button", { name: `Options for page ${index}` }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.locator("#pname").fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".pages-list")).toContainText(name);
}

export function pageRow(page: Page, name: string): Locator {
  return page.locator(".page-row", { hasText: name });
}

/** Synthetic pointer event (iPad Pencil = pointerType "pen", finger = "touch"). */
export async function pointerSequence(page: Page, kind: "pen" | "touch", points: [number, number][], pressure = 0.6): Promise<void> {
  await page.evaluate(
    ({ kind, points, pressure }) => {
      const host = document.querySelector(".viewport") as HTMLElement;
      const id = kind === "pen" ? 11 : 22;
      const fire = (type: string, [x, y]: [number, number]) =>
        host.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: kind, isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, pressure: type === "pointerup" ? 0 : pressure, button: 0, buttons: type === "pointerup" ? 0 : 1, width: kind === "pen" ? 1 : 12, height: kind === "pen" ? 1 : 12 }));
      fire("pointerdown", points[0]!);
      for (const p of points.slice(1)) fire("pointermove", p);
      fire("pointerup", points[points.length - 1]!);
    },
    { kind, points, pressure }
  );
}
