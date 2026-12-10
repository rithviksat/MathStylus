# Build & install MathStylus from Windows (no Mac, no cost)

You write/edit code on Windows → GitHub builds it on a free Mac in the cloud → you install the result on your iPad from Windows.
**Privacy:** only source code goes to GitHub. Your notebooks live only on the iPad and are never uploaded.

## 1. One-time installs (all free)
1. **Git for Windows** — https://git-scm.com/download/win (already installed on this PC).
2. **GitHub account** — https://github.com/signup (free).
3. **iTunes + iCloud for Windows** — install the versions from https://www.apple.com/itunes/ (the *non-Microsoft-Store* installers are needed by Sideloadly/AltStore). Use your Apple ID.
4. **Sideloadly** — https://sideloadly.io (free). Alternative: AltStore (https://altstore.io).
5. iPad: Settings → Privacy & Security → turn on **Developer Mode** (iPad restarts). Appears after the first sideload attempt.

## 2. Put the code on GitHub (public repo, source only)
In PowerShell:
```powershell
cd "<path to your MathStylus\MathNotebook folder>"
git config user.name "<your GitHub username>"
git config user.email "<your GitHub noreply email, see github.com/settings/emails>"
git init
git add .
git status          # CHECK: no PDFs/notes/keys listed
git commit -m "MathStylus Phase 1"
git branch -M main
```
On github.com: **New repository** → name `MathStylus` → **Public** → no README → Create. Then:
```powershell
git remote add origin https://github.com/<YOUR-USERNAME>/MathStylus.git
git push -u origin main
```
(Git will open a browser window to sign in the first time.)

## 3. Run the build
1. On GitHub open the repo → **Actions** tab → "Build and Test" (it starts automatically after the push).
2. Two jobs run: **Unit tests** then **Build unsigned IPA**. Takes ~5–10 minutes.
3. If a job is red: open it, copy the log text (or download the `test-logs` / `build-log` artifacts) and paste it to me. I will fix the code.
4. If green: scroll to **Artifacts** → download `MathStylus-ipa` → unzip → `MathStylus.ipa`.

## 4. Install on the iPad
1. Plug the iPad into the PC with a cable; tap **Trust** on the iPad.
2. Open **Sideloadly** → drag `MathStylus.ipa` in → choose your iPad → enter your Apple ID → **Start**.
3. On the iPad: Settings → General → **VPN & Device Management** → your Apple ID → **Trust**.
4. Open MathStylus.

**Free Apple ID limits:** the app stops opening after **7 days** — repeat step 4 (same IPA is fine). Your notebooks are kept as long as you *update/re-install over the existing app* and do **not delete** it. Max 3 sideloaded apps at once.

## 5. Updating the app WITHOUT losing your notebooks
Your notebooks live inside the app's private storage on the iPad. They survive an update **only if the new version is installed over the old one**. Follow exactly:
1. **Do NOT delete MathStylus from the iPad** (deleting erases all notebooks).
2. Download the new `MathStylus.ipa` from the green Actions run (Artifacts → `MathStylus-ipa`).
3. Open Sideloadly, drag in the new IPA, pick the iPad, and sign in with the **same Apple ID you used before** (a different Apple ID creates a different app identity and the install can fail or start empty).
4. Press Start. Sideloadly replaces the app in place; the iPad keeps the data.
5. Open the app and check your notebooks are still there. Do this check with a notebook you don't mind losing the first time you update.
Also: repeat this install every 7 days (free Apple ID) — same steps keep your data.
Version 0.2.0 does not change the data format, so existing notebooks and pages load as before.
Backup/export to Files comes in Phase 7; until then there is no second copy of your notes.

## 6. Phase 1 on-device test list (tell me results)
- [ ] Create folder, rename it, change color/icon; create a subfolder; move folder into another; try moving it into its own subfolder (should be refused).
- [ ] Create notebook with a cover color and a photo cover; open it.
- [ ] Add pages (after current / end / with template), reorder in "Select" mode, multi-select duplicate/delete/move, rename, bookmark.
- [ ] Change template and paper settings; save/apply a preset.
- [ ] Pin items; check Home/Favorites/Recents; search by name.
- [ ] Force-quit the app (swipe up), reopen: everything still there.
- [ ] Light/dark mode and accent color in Settings.
- [ ] Rotate iPad portrait/landscape.

## 7. v0.2.0 test list (tell me what works and what doesn't)
**Page deletion (the bug):**
- [ ] Notebook with 5 pages. Long-press Page 3 in the sidebar → Delete Page… → dialog says "Delete Page 3?" → Delete. Only page 3 disappears; page 1 is still there with its writing.
- [ ] Repeat for Page 1, the last page, and with ⋯ menu → "Delete Page N…" (deletes the page you're viewing).
- [ ] Select → tick two pages → trash → both go, others stay.
- [ ] Try to delete the only page: it should refuse.

**Apple Pencil canvas:**
- [ ] Open a notebook: pages stack vertically; scroll with one finger; pinch to zoom; double-tap to zoom in/out.
- [ ] Pencil writes; finger never leaves ink (finger just scrolls). Resting your palm doesn't draw.
- [ ] Tool palette at the bottom: try pen, marker (highlighter), pencil, eraser (stroke and pixel), lasso (select, move, resize, copy/delete), ruler, colors, thickness.
- [ ] Undo / redo buttons in the top bar.
- [ ] Laser pointer button: draw with the Pencil → glowing trail fades; nothing is saved; change color/size with the dot menu.
- [ ] Write on page 1, scroll to page 3, write, force-quit the app, reopen: both are still there.
- [ ] Change the paper (doc icon) on a page with writing: writing stays.
- [ ] Page thumbnails in the sidebar show your handwriting.
- [ ] Zoomed-in ink looks sharp (not blurry); scrolling feels smooth; no lag while writing.
- [ ] Pencil 1 has no hover/double-tap; pressure and tilt should affect ink.

## 8. Preserving your data
- Don't delete the app from the iPad (that erases its data).
- Phase 7 adds backup/export to Files. Until then, treat data as "lives in the app".

## If you ever get a Mac
Open the folder, run `brew install xcodegen && xcodegen generate`, open `MathStylus.xcodeproj` in Xcode, select your iPad, Run. (Free account works the same, 7-day limit.)
