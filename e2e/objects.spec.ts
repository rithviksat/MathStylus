import { expect, test, type Page } from "@playwright/test";
import { createNotebook, openApp, openNotebook, visiblePageBox } from "./helpers";

async function fresh(page: Page, title: string): Promise<void> {
  await openApp(page);
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase("mathstylus"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.reload();
  await createNotebook(page, title);
  await openNotebook(page, title);
}

interface Obj { id: string; kind: string; x: number; y: number; w: number; h: number; text?: { text: string; bold: boolean; fontSize: number; fontKey: string }; hasBlob: boolean }

/** Rows from IndexedDB, with the image Blob replaced by a flag (Blobs can't cross into the test process). */
async function objects(page: Page): Promise<Obj[]> {
  return page.evaluate(
    () => new Promise<Obj[]>((resolve, reject) => {
      const req = indexedDB.open("mathstylus");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const all = db.transaction("objects").objectStore("objects").getAll();
        all.onsuccess = () => {
          db.close();
          resolve((all.result as any[]).map((r) => ({ id: r.id, kind: r.kind, x: r.x, y: r.y, w: r.w, h: r.h, text: r.text, hasBlob: r.image?.data?.bytes instanceof ArrayBuffer })));
        };
        all.onerror = () => reject(all.error);
      };
    })
  );
}

const tool = (page: Page, name: string) => page.getByRole("toolbar", { name: "Drawing tools" }).getByRole("button", { name, exact: true }).click();

async function placeText(page: Page, text: string, at: [number, number] = [150, 200]): Promise<void> {
  await tool(page, "Text");
  const b = await visiblePageBox(page);
  await page.mouse.click(b.x + at[0], b.y + at[1]);
  await expect(page.locator('.obj-text[contenteditable="true"]')).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
}

test("text tool: tap the page, type, and the text box is saved", async ({ page }) => {
  await fresh(page, "Text box");
  await placeText(page, "x² + 3x = 9");
  await expect.poll(async () => (await objects(page)).map((o) => o.text?.text)).toEqual(["x² + 3x = 9"]);
  await expect(page.locator(".obj-text")).toContainText("x² + 3x = 9");
  await page.reload();
  await expect(page.locator(".obj-text").first()).toContainText("x² + 3x = 9");
});

test("an empty text box disappears when you click away", async ({ page }) => {
  await fresh(page, "Empty box");
  await tool(page, "Text");
  const b = await visiblePageBox(page);
  await page.mouse.click(b.x + 150, b.y + 200);
  await expect(page.locator('.obj-text[contenteditable="true"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await objects(page)).length).toBe(0);
});

test("select tool: move a text box, delete it from the bar, and undo brings it back", async ({ page }) => {
  await fresh(page, "Move delete");
  await placeText(page, "move me");
  await tool(page, "Select");
  const box = page.locator(".obj-text").first();
  const before = (await objects(page))[0]!;
  const r = (await box.boundingBox())!;
  await page.mouse.move(r.x + 20, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + 120, r.y + 90, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await objects(page))[0]!.x).toBeGreaterThan(before.x + 40);

  await page.getByRole("button", { name: "Delete object" }).click();
  await expect.poll(async () => (await objects(page)).length).toBe(0);
  await page.locator('button[aria-label="Undo"]').click();
  await expect.poll(async () => (await objects(page)).length).toBe(1);
  // another undo reverses the move
  await page.locator('button[aria-label="Undo"]').click();
  await expect.poll(async () => (await objects(page))[0]!.x).toBeCloseTo(before.x, 0);
});

test("text styling from the bar: bigger, bold, and font", async ({ page }) => {
  await fresh(page, "Styling");
  await placeText(page, "style me");
  await tool(page, "Select");
  await page.locator(".obj-text").first().click();
  await page.getByRole("button", { name: "Larger text" }).click();
  await page.getByRole("button", { name: "Bold" }).click();
  await page.getByRole("toolbar", { name: "Object actions" }).getByLabel("Font").selectOption("serif");
  await expect.poll(async () => (await objects(page))[0]!.text).toMatchObject({ fontSize: 22, bold: true, fontKey: "serif" });
});

test("double-click a text box to edit its text again", async ({ page }) => {
  await fresh(page, "Edit again");
  await placeText(page, "first");
  await tool(page, "Select");
  await page.locator(".obj-text").first().dblclick();
  await expect(page.locator('.obj-text[contenteditable="true"]')).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.type(" and more");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await objects(page))[0]!.text?.text).toBe("first and more");
});

test("insert a picture, resize it, and it is still there after a reload", async ({ page }) => {
  await fresh(page, "Pictures");
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 200; c.height = 120;
    const x = c.getContext("2d")!; x.fillStyle = "#e8590c"; x.fillRect(0, 0, 200, 120); x.fillStyle = "#fff"; x.fillRect(20, 20, 60, 60);
    return c.toDataURL("image/png").split(",")[1]!;
  });
  await page.locator('input[aria-label="Choose picture"]').setInputFiles({ name: "test.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await expect.poll(async () => (await objects(page)).filter((o) => o.kind === "image" && o.hasBlob).length).toBe(1);
  await expect(page.locator(".obj-img")).toBeVisible();
  await expect(page.getByRole("button", { name: /Current tool: Select/ })).toBeVisible();

  const before = (await objects(page))[0]!;
  const handle = (await page.locator('.obj.sel [data-handle="se"]').boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 120, handle.y + 80, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await objects(page))[0]!.w).toBeGreaterThan(before.w + 30);
  const after = (await objects(page))[0]!;
  expect(after.w / after.h).toBeCloseTo(before.w / before.h, 2); // picture keeps its shape

  await page.reload();
  await expect(page.locator(".obj-img")).toBeVisible();
});

test("a notebook cover photo is saved and shown after a reload", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase("mathstylus"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.reload();
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 300; c.height = 400;
    const x = c.getContext("2d")!; x.fillStyle = "#0ca678"; x.fillRect(0, 0, 300, 400);
    return c.toDataURL("image/png").split(",")[1]!;
  });
  await page.getByRole("button", { name: "New Notebook" }).first().click();
  await page.locator("#ntitle").fill("With photo");
  await page.locator('.sheet input[type="file"]').setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await expect(page.locator(".sheet .cover img")).toBeVisible();
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.locator(".tile-notebook .cover img")).toBeVisible();
  await page.reload();
  await expect(page.locator(".tile-notebook .cover img")).toBeVisible();
});
