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
Open the app from the Home Screen icon. If you installed it earlier, close it completely and reopen it with internet so the "new version ready — Reload" banner appears, then tap **Reload**.

**A. Gestures (the first bug)**
- [ ] One finger drags the pages up and down (with a little momentum). Two fingers pinch-zoom. Double-tap with a finger zooms in, and again zooms out.
- [ ] If anything still fails: Settings → **Palm and wrist rejection → Show input diagnostics** (or notebook ⋯ → Input diagnostics). Touch the page and send me a screenshot of the black box — it shows the finger size the iPad reports and whether each touch was accepted.
- [ ] Palm rejection: while writing with the Pencil, rest your palm/fingers. Try **Standard**, then **Strict** and **Off** (Settings or notebook ⋯). Which one feels right?

**B. Tools you can see**
- [ ] Tap each tool: its **name flashes** and the pill in the top bar shows it.
- [ ] **Double-tap** a tool: its options appear (size, color, opacity, preview, presets; eraser type; etc.).

**C. Pages**
- [ ] The dashed **Add page** button under the last page adds a blank page. The top-bar **+** adds a blank page after the current one.
- [ ] **Hold** a page in the list: its menu appears with **Duplicate**.
- [ ] Deleting a middle page, then page 1, removes only the page you chose.

**D. New in this version**
- [ ] **Scribble to erase:** write two words, then scribble back and forth over one. Only that word disappears; a toast offers **Undo**. Try a small scribble over just one letter. Try scribbling on empty paper (it should just stay as ink). Turn it off/tune it in Settings → Scribble to Erase or the Pen options.
- [ ] **Shapes:** choose Shapes, double-tap it to pick line / arrow / rectangle / ellipse / triangle, then drag.
- [ ] **Hold to snap:** with the pen, draw a rough circle or rectangle and keep the Pencil still for half a second before lifting — it becomes a clean shape (toast with Undo).
- [ ] **Ruler:** tap the ruler button, drag the middle knob to move it, the end knobs to rotate it, then draw along its edge: the line is perfectly straight.
- [ ] **Text:** choose Text, tap the page, type. Choose Select, tap the text box to move it, resize it with the bottom corners, and use the bar for size / bold / italic / font / color. Double-tap the box to edit it again.
- [ ] **Pictures:** tap the picture button and choose a photo. Move and resize it. Undo / redo work for all of this together with your writing.

**E. Safety**
- [ ] Close the app completely and reopen it: everything is still there. Airplane mode: still works.
- [ ] Settings → Back Up saves a file in Files; Restore from it works.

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
