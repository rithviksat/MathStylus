# MathStylus on your iPad (no Mac, no AltStore, no cost)

MathStylus is a web app you install from Safari. Your notebooks live **only on the iPad** (inside the app's browser storage). Nothing is uploaded; the website only serves the app's code.

## 1. One-time: turn on the free web hosting (GitHub Pages)
1. Open https://github.com/rithviksat/MathStylus → **Settings** → **Pages** (left sidebar).
2. Under **Build and deployment → Source**, choose **GitHub Actions**. (No other setting.)
3. Go to the **Actions** tab. When the latest run "CI and Deploy" shows green checks (≈4–6 minutes), the site is live at
   **https://rithviksat.github.io/MathStylus/**
If the **deploy** job fails with "Pages not enabled", do step 2 and click **Re-run all jobs**.

## 2. Install on the iPad
1. Open Safari (not Chrome) and go to https://rithviksat.github.io/MathStylus/
2. Tap **Share** (square with arrow) → **Add to Home Screen** → **Add**.
3. Open MathStylus **from the Home Screen icon**. It opens full screen with its own icon and launch screen.
4. Wait for "Ready to use offline" the first time (needs internet once). After that it works in airplane mode.

## 3. Updates
When you (or I) publish a new version, the app shows **"A new version of MathStylus is ready — Reload"** the next time it is opened with internet. Tap Reload. Your notebooks are kept.

## 4. Protect your notebooks
- Use the Home Screen icon (installed web apps are not cleaned up like ordinary Safari tabs).
- **Settings → Back Up** saves one file to Files/iCloud Drive via the share sheet. Do it regularly. **Restore** puts everything back on any device.
- Don't use "Clear History and Website Data" in Safari settings for this site — that erases the notebooks. Removing the Home Screen icon can also erase them: back up first.

## 5. What to test on the iPad (tell me what fails)
Open the app from the Home Screen icon with internet on; when the "new version ready" banner appears, tap **Reload** (close and reopen the app if you don't see it).

**A. Strokes that used to be skipped**
- [ ] Write lots of quick strokes, letters and words for a few minutes, including right after resting your hand. Does every stroke appear now?
- [ ] If one is still missed: Settings → Palm and wrist rejection → **Show input diagnostics**, write again, and send a screenshot of the black box. It now says things like "recovered stale stroke" or "committed on cancel" when it had to rescue a stroke.

**B. Smooth writing**
- [ ] Write normally: is the line smoother than before? Open the Pen options (double-tap Pen) and try the **Smoothing** slider: 0 % (raw), 50 % (default), 100 %. Which feels best? Does the line lag behind the Pencil tip at higher values?

**C. Scribble to erase** (Settings → Scribble to Erase to tune)
- [ ] Write two words and scribble back and forth over one — quick and slow, small and big, zig-zag and loopy. Does the word disappear each time? (Toast gives you **Undo**.)
- [ ] Scribble over just part of a word: only the strokes you covered go (unless you covered most of the word).
- [ ] Scribble on empty paper: it just stays as ink. Scribble right beside writing without touching it: a message says it was kept as ink.
- [ ] When one doesn't work, the diagnostics box says why (e.g. "2 sweeps (needs 4)"). Send me a screenshot.

**D. Pages**
- [ ] The dashed **Add page** under the page list, and the **+** in the top bar, make a new page with the **same paper** as the page before it (lines, grid, colour…) but empty.
- [ ] The small arrow next to **+** has **Blank page (default paper)** and any paper type.
- [ ] **Hold a page** in the list: the menu has Duplicate and **Change Page Type…** — pick a type and your writing stays. Try Undo in the toast. In Select mode, tick several pages and use the paper icon to change them all.

**E. Still worth a quick check**
- [ ] Finger scroll / pinch / double-tap zoom; palm rejection modes; tool names and double-tap options.
- [ ] Shapes, hold-to-snap, ruler, text boxes, pictures, undo/redo.
- [ ] Close the app completely and reopen: everything is there. Settings → Back Up works.

## For development on Windows
```
npm install            # once
npm run dev            # http://localhost:5173 (desktop browser)
npm test               # unit tests
npm run typecheck
npx playwright test    # browser tests (Chromium + WebKit)
npm run build          # production build into dist/
git add . ; git commit -m "message" ; git push   # pushing to main deploys automatically
```
