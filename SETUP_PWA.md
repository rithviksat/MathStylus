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
**Pencil & canvas**
- [ ] Open a notebook. Write with the Pencil — does it feel smooth? Rate latency 1–5. Does pressure change line thickness?
- [ ] Rest your palm and fingers on the screen while writing: nothing should be drawn or scroll.
- [ ] One finger scrolls the pages; two fingers pinch-zoom; double-tap zooms in/out. Does zoomed ink stay sharp?
- [ ] Pen, pencil, highlighter, colors, size/opacity sliders; save a preset.
- [ ] Eraser (whole stroke / part of stroke), undo, redo.
- [ ] Lasso: circle some writing → move it, resize with a corner, rotate with the top handle, copy, duplicate, recolor, delete.
- [ ] Laser pointer: trail fades, nothing is saved. Hand tool: Pencil drags the page.
- [ ] Rotate the iPad: layout and ink positions stay right.
**Notebooks**
- [ ] Create folders/subfolders/notebooks; pin, move, duplicate, delete; cover color and cover photo.
- [ ] Add pages, rename, bookmark, change paper, reorder (⋯ → Move Up/Down), move to another notebook.
- [ ] **Delete a middle page, then page 1, then the last page: only the chosen page disappears and the others keep their writing.**
- [ ] Close the app completely (swipe up) and reopen: everything is still there. Turn on airplane mode: still works.
- [ ] Settings → Back Up produces a file in Files; Restore from it works.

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
