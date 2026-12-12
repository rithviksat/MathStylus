// Serves dist/ at the GitHub Pages path (/MathStylus/) and checks it loads, registers the service worker
// and works offline in Chromium and WebKit. Run after:  BASE_PATH=/MathStylus/ npm run build
// Usage: node scripts/check-pages-build.mjs
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "@playwright/test";

const viteBin = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
// LIVE_URL=https://rithviksat.github.io/MathStylus/ node scripts/check-pages-build.mjs   -> test the deployed site instead
const PORT = 4174;
const live = process.env.LIVE_URL;
const server = live ? null : spawn(process.execPath, [viteBin, "preview", "--port", String(PORT), "--strictPort"], {
  env: { ...process.env, BASE_PATH: "/MathStylus/" },
  stdio: "ignore"
});

const url = live ?? `http://localhost:${PORT}/MathStylus/`;
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(url)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 200));
}

let failed = false;
try {
  for (const [name, type] of [["chromium", chromium], ["webkit", webkit]]) {
    const browser = await type.launch();
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
    const page = await ctx.newPage();
    const problems = [];
    page.on("pageerror", (e) => problems.push(String(e)));
    page.on("response", (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    await page.goto(url);
    await page.getByRole("heading", { level: 1 }).waitFor();
    const scope = await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.scope));
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload();
    const heading = await page.getByRole("heading", { level: 1 }).textContent();
    const ok = scope === url && !!heading && problems.length === 0;
    if (!ok) failed = true;
    console.log(`${ok ? "OK  " : "FAIL"} ${name}: scope=${scope} offline-heading=${JSON.stringify(heading)} problems=${JSON.stringify(problems)}`);
    await browser.close();
  }
} finally {
  server?.kill();
}
process.exit(failed ? 1 : 0);
