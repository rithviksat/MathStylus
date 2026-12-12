# PROJECT_STATUS — MathStylus PWA

_Last updated: 2026-12-11 — Phase 0 + 1 + 2 (foundation, notebooks, ink engine) complete in code and tested in desktop browsers; **not yet tried on an iPad**._

## What this is now
The native Swift/iOS app was abandoned (no Mac, 7-day sideloading, no way to run anything locally). MathStylus is rebuilt as an installable **Progressive Web App**: iPad Safari → Share → Add to Home Screen. The old native code is preserved in git at tag `native-final`.

## Testing legend
- **Automated** = checked by tests that really ran (numbers below).
- **Desktop browsers** = run in real Chromium and WebKit (Safari's engine) on Windows with synthetic mouse / pen / touch events. This is strong evidence for logic and UI flow, but it is **not** an iPad: it says nothing about Apple Pencil latency, pressure feel, Safari gestures, or home-screen install behavior.
- **Needs iPad** = only you can confirm.

## Test results (latest local run)
- Unit tests (Vitest): **81 passed** — core rules, sorting, page deletion, vertical layout, paper templates, repository against a real IndexedDB implementation, ink serialization/geometry/history/store, camera math, routing, backup/restore.
- Browser tests (Playwright): **20 passed** (10 scenarios × Chromium + WebKit): library CRUD, cycle-safe folder moves, drawing + persistence across reload, undo/redo, eraser, Pencil-vs-finger (palm) rejection with stored pressure, **page deletion regression** (delete page 3, then page 1, cancel, last-page protection, ink stays with the right page), paper change keeps ink, lasso select/delete/undo, backup file, offline reload with the service worker.
- Typecheck: clean. Production build: succeeds; PWA manifest + service worker generated.
- **Cloud CI (GitHub Actions, Linux, Node 24, commit 26eedce):** typecheck OK, 81 unit tests passed, 20 browser tests passed (Chromium + WebKit), production build for the `/MathStylus/` path verified (manifest, service worker, icons). Deploy to Pages was blocked only because Pages was not yet enabled in repo settings.

## Done (implemented AND automatically tested)
Notebook system: folders (nested, pin, move with cycle protection, cascade delete with count warning), notebooks (create, covers color/photo, pin, duplicate, move, delete), pages (add after/at end/with template, duplicate, rename, bookmark, **ID-based delete with named confirmation and ≥1 page rule**, reorder, multi-select, move to another notebook), paper templates (blank, lined, grid, dotted, Cornell, graph, math grid, worksheet) with colors/spacing/size/margins/presets, changing paper never touches ink, autosave (debounced 0.7 s + flush on hide/leave), whole-library backup/restore, offline use after first load.
Ink: pen / pencil / highlighter with pressure-shaped strokes, stroke eraser, partial eraser (logic), lasso (select, delete, undo), undo/redo across pages, Pencil draws while fingers/palm never do, persistent storage per page.

## Implemented but not fully verified (`[~]`)
- Everything that depends on real Pencil/iPad feel: latency, smoothness, pressure curve, tilt, zoom/pan inertia, double-tap zoom, pinch, laser pointer, lasso move/resize/rotate handles (math is unit-tested; the touch handling is not), eraser sizing, popover/menu behavior on touch.
- PWA install, splash screens, status bar, safe areas, orientation changes, home-screen storage persistence.
- Search, sort, favorites/recents screens, cover photo upload, page reorder via menu, settings (render-tested only by screenshots).

## Not started (still required — nothing is dropped)
Phase 3 Scribble-to-Erase + handwriting→text + fonts; Phase 4 math engine, solutions, word problems, formula library, calculator, equation editor; Phase 5 handwritten-math recognition + math bubble; Phase 6 graphing + geometry; Phase 7 flashcards/quizzes/study guides/tutor; Phase 8 PDF/image import, annotate, export, page/notebook export, global handwriting search; Phase 9 polish/accessibility/perf. Also still open from Phase 2: shapes/straight lines/arrows/ruler, text boxes, image insertion, drag-to-reorder pages.

## Architecture
- TypeScript + React + Vite; Dexie (IndexedDB); Zustand; vite-plugin-pwa (Workbox service worker, update prompt); perfect-freehand for stroke outlines. No backend, no accounts, no network needed after first load.
- `src/core` pure rules (ported from the Swift package, same tests) · `src/notebook` templates/deletion/layout (pure) + screens · `src/db` schema, repository (all structural edits), backup · `src/ink` stroke model, geometry, history, store, renderer, camera, **viewport controller** · `src/library` home/library/settings/sheets · `src/ui` icons, menu, sheets.
- Strokes are vector, stored in **page units**; ink lives in its own table (`ink`) apart from page rows, so paper edits can never touch handwriting.
- The viewport is a custom camera (translate/scale on one "world" element). Only pages near the screen are mounted (memory on a 4 GB iPad). Paper is SVG (crisp at any zoom, no bitmap memory); ink is two canvases per page (highlighter under pen), re-rasterized when zoom settles, capped at 3.5 px per page unit.
- Input routing: `pointerType` pen/mouse draw; touch navigates (1 finger pan with inertia, 2 fingers pinch, double-tap zoom); touches are ignored while/just after the pen is down and for large contacts. Optional "Draw with finger".

## Honest limits of a web app (not PencilKit)
No ink prediction or system latency tricks (expect somewhat more lag than PencilKit); no system tool palette or Scribble; Pencil tilt/azimuth availability in Safari is unverified; palm rejection is software-based; iOS has no File System Access API (backups go through the share sheet / Files); Safari may evict storage for sites not installed to the Home Screen — install it and keep backups. Handwriting/math recognition has no Apple Vision to lean on and will be built and trained by us (lower accuracy than Vision for plain text).

## Known issues / follow-ups
- No drag-to-reorder for pages yet (Move Up/Down in the page menu works).
- Undo history is per session (not saved across reloads).
- Pixel (partial) eraser has unit tests but no browser test yet.
- Old native app on the iPad can be deleted whenever you like (its data was test data).

## Next
1. Deploy to GitHub Pages (enable Pages → Source: GitHub Actions once), install on the iPad, run the checklist in `SETUP_PWA.md`, report back.
2. Fix whatever the iPad shows (expect tuning of latency/gestures), then Phase 3.
