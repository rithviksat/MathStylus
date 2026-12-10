# PROJECT_STATUS

_Last updated: 2026-12-09 — Phase 2 + page-deletion fix + redesign (v0.2.0)_

## Honest summary
- **Phase 1** compiled and its package tests passed in CI. You installed it and found the page-deletion bug and the plain UI.
- **v0.2.0** (deletion fix, redesign, Phase 2 canvas) first produced an EMPTY IPA (no executable -> Sideloadly "Main missing"). Cause: the code had compile errors, and the CI build step piped `xcodebuild` through `tee` without `pipefail`, so the failure was hidden and a hollow IPA was still uploaded. My earlier "all jobs passed" report for that run was wrong.
- **Fixed:** CI now uses pipefail, verifies the .app (executable exists, arm64, bundle ID unchanged, iPad family) and the IPA (contains executable, >100 KB), and prints real errors as annotations. Two compile errors were fixed (non-public package initializer, malformed test).
- **Now verified by CI (commit cb6968f):** 38 package tests + 12 SwiftData app tests pass with 0 failures; Release iPad build succeeds; IPA verified (executable 2.6 MB arm64, `com.personal.mathstylus.app`).
- **Still NOT verified:** anything that needs a device — Pencil feel, zoom sharpness, laser pointer, visual design, and that Page 1 is no longer deleted by mistake. Those stay `[~]`.

## Environment facts
- Dev machine: Windows 11, no Mac. Free Apple ID. Target: iPad 10th gen (A14, 4 GB), Apple Pencil 1st gen, iPadOS 18+.
- Build path: GitHub Actions (macOS runner, public repo `rithviksat/MathStylus`, source only) → unsigned IPA → Sideloadly. See SETUP_NO_MAC.md.
- Deployment target iOS 17.0. Free-signing limits: 7-day expiry, 3 apps, no iCloud.

## Bug fixed: deleting the wrong page
Root cause could not be reproduced without a device. Defects found in the old flow and removed:
1. The confirmation alert read the pages to delete from `@State` that SwiftUI clears when the alert dismisses (action/binding ordering is not guaranteed), so the delete target was not pinned.
2. Selection and deletion relied on array/positional state and on "keep at least one page" logic that silently trimmed the target list.
New flow: `PageDeleteRequest` captures exact page UUIDs by value → `PageDeletion.plan` (pure, in `NotebookLogic`) → `LibraryService.deletePages(ids:...)` deletes only those IDs, renumbers survivors without changing identity or content, and picks the next page. Deleting every page is rejected. The confirmation names the page ("Delete Page 3?").
**Needs your confirmation on the iPad** that Page 1 is no longer deleted when another page is chosen.

## Verified (by CI)
- 38 package tests (sorting, folder rules, page ordering, templates, page deletion, vertical layout) pass.
- 12 SwiftData tests of the real `LibraryService` (delete page 1/2/middle/last, all positions, min-one-page, other notebooks untouched, reorder, duplicate, template change keeps drawing) pass on an iPad simulator.
- App builds for iPad (Release, arm64); IPA structure verified.

## Written, compiles + logic tested, NOT verified on device (v0.2.0)
- Design system + redesigned Home, Library, Favorites, Recents, Settings, sidebar, tiles, covers, notebook screen.
- PencilKit canvas: continuous vertical scroll of pages, pinch zoom, double-tap zoom, Apple Pencil writes / fingers scroll+zoom, PKToolPicker (pens, highlighter/marker, pencil, eraser, lasso, ruler, colors), undo/redo, custom laser pointer, debounced persistent drawing storage, page thumbnails with real handwriting, only nearby pages get live canvases.

## Architecture decisions (new)
- One `PagesScrollView` (UIScrollView) hosts all pages; each live page is `PageCanvasView` = `PaperBackgroundView` + `PKCanvasView` laid out in **page units** and scaled by a transform, so strokes keep their size across rotation/devices. Raster scale is raised for crispness and capped at 3.5× for memory.
- `NotebookCanvasController` (@Observable) bridges SwiftUI ↔ UIKit: owns the shared `PKToolPicker`, debounced (0.7 s) off-main-thread `PKDrawing` serialization, flush on leave/background, undo state.
- Drawing policy `.pencilOnly` by default (palm rejection + finger navigation); optional "Draw with finger" in Settings/⋯ menu (two fingers then scroll).
- All canvases share the window's UndoManager; undo of a page whose canvas was recycled off-screen is skipped (known limitation).
- Laser pointer is a separate overlay + Pencil-only gesture; it never writes to a page.
- Pure logic goes in `Packages/NotebookLogic` so CI can test it.

## Files created in v0.2.0
`App/Canvas/` (PageCanvasView, PagesScrollView, NotebookCanvasController, NotebookCanvasView, LaserOverlayView, PageThumbnail), `App/Core/DesignSystem.swift`, `MathStylusTests/LibraryServiceTests.swift`, `Packages/NotebookLogic/.../PageDeletion.swift`, `VerticalPageLayout.swift`.
## Files modified in v0.2.0
`NotebookView`, `RootView`, `HomeView`, `LibraryView`, `Tiles`, `SettingsView`, `Theme` (pref key), `LibraryService` (new `deletePages`), `project.yml` (test target, v0.2.0), `build.yml` (app-test job), tests.

## Known limitations / risks
- Expect possible compile errors in the new UIKit code; fix round after CI.
- Shapes tool, straight-line/arrow tools, text/image/equation insertion, pixel-eraser customization beyond PencilKit's own, and per-pen favorites beyond PKToolPicker are NOT done yet (still `[ ]`).
- Pencil 1 has no hover/squeeze/double-tap; PencilKit handles pressure/tilt.
- Zoom crispness relies on raising `contentScaleFactor`; to be checked on device.
- No backup/export yet (Phase 7): do not delete the app from the iPad.

## Remaining
1. Read CI result; fix any failures.
2. User installs v0.2.0 over the old app (SETUP_NO_MAC.md §5) and runs the checklist in §6–7.
3. Mark verified items `[x]`; then Phase 3 (Scribble-to-Erase, handwriting).
