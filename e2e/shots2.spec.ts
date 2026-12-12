import { test } from "@playwright/test";
import { createNotebook, drawLine, openApp, openNotebook } from "./helpers";

test("screenshots: tool name, specs, page list +, diagnostics", async ({ page }) => {
  test.skip(!process.env.SHOTS, "design screenshots only on demand");
  await page.addInitScript(() => {
    localStorage.setItem("mathstylus.settings", JSON.stringify({ state: { showDiagnostics: true, palmRejection: "standard", appearance: "system", accent: "#3B5BDB", sort: "modified", defaultTemplate: "lined", fingerDraws: false }, version: 1 }));
  });
  await openApp(page);
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase("mathstylus"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.reload();
  await createNotebook(page, "Algebra");
  await openNotebook(page, "Algebra");
  await drawLine(page, [90, 120], [330, 150]);
  await page.getByRole("button", { name: "Add blank page at end" }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Eraser", exact: true }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: "e2e/shots/7-tool-name.png" });
  await page.getByRole("button", { name: "Highlighter", exact: true }).dblclick();
  await page.waitForTimeout(350);
  await page.screenshot({ path: "e2e/shots/8-specs.png" });
});
