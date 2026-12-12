# PROJECT_STATUS — MathStylus PWA

_Last updated: 2026-12-11 — iPad fixes + blueprint area (1) built and tested on a PC; **area (1) is waiting for your iPad test**._

## What this is
MathStylus is an installable, offline-first Progressive Web App (Safari → Add to Home Screen). The old native Swift app is preserved at git tag `native-final`. Live site: https://rithviksat.github.io/MathStylus/ — setup and the iPad test list are in `SETUP_PWA.md`.

## Testing legend
- **Automated** = real test runs (numbers below). **Desktop browsers** = Chromium + WebKit (Safari's engine) on a PC with synthetic mouse / pen / touch events — strong evidence for logic and UI flow, but **not an iPad**: it says nothing about Pencil latency/pressure feel, real finger contact behaviour, or home-screen install quirks.
- **Needs iPad** = only you can confirm.

## Latest test results (local)
- Unit tests (Vitest): **137 passed** — rules, sorting, page deletion, layout, templates, repository on real IndexedDB, ink geometry/history/store, camera, palm filter, tap/long-press timing, scribble detection + targeting, shape fitting, ruler snapping, objects + unified undo, backup v1/v2, image bytes, DB upgrade v1→v2.
- Browser tests (Playwright): **91 passed, 2 flaky (passed on automatic retry), 5 skipped by design** across Chromium + WebKit — library flows, drawing/persistence, eraser, lasso, Pencil-vs-finger, **finger scroll/pinch/double-tap with 60 px fingertips (and 140 px in standard mode)**, palm modes (off/standard/strict), tool names and double-tap specs, add-page behaviour, hold-a-page menu, scribble erase (word / part / empty paper / off / not-a-scribble), shapes, hold-to-snap, ruler, text boxes, pictures, cover photos, backup, offline.
- Cloud CI on the previous deploy (commit 1a7423b): all jobs green, site live.

## What changed this round
**Fixes from your first iPad test**
1. *Gestures:* root cause found in the code — every finger touch wider than 40 px was rejected as a "palm", and iPad fingers report wider than that. Contact size is now used only in the opt-in Strict mode. Added a movement threshold so a resting hand doesn't scroll, lost-event recovery, and an **input diagnostics overlay** (Settings → Palm and wrist rejection, or notebook ⋯ menu) that shows exactly what the iPad reports.
2. *Tool clarity:* current-tool pill, name flashes on equip, **double-tap a tool for its specifications**.
3. *Add page:* always a fresh blank page; a **+ below the newest page**; hold a page for its menu (Duplicate kept).
4. *Palm rejection option:* Off / Standard / Strict (Settings and notebook ⋯ menu).

**Blueprint area (1): Scribble-to-Erase + shapes / ruler / text / images**
- Scribble-to-Erase, Shapes + hold-to-snap, Ruler, Text boxes, Pictures (details in FEATURE_CHECKLIST.md).
- Pictures and covers are stored as raw bytes (a WebKit IndexedDB limitation with Blobs was found and avoided); older Blob covers still display.
- One undo history now covers ink and objects. Database upgraded to v2 (new `objects` table); an upgrade test proves existing notebooks and ink survive. Backups are now format v2 and still accept v1 files.

## Not verified (needs your iPad)
Pencil feel/latency, real finger contact sizes (the diagnostics overlay will show them), pinch/double-tap on hardware, palm behaviour with your hand, scribble feel on real handwriting (thresholds may need tuning), hold-to-snap timing, ruler dragging with a finger, text editing with the iPad keyboard, picture picker on iPad, PWA install and storage persistence.

## Architecture notes
- `src/ink/` — stroke model, geometry, history/store (unified undo: ink patches + object commands), renderer, camera, **viewport controller** (pointer routing, palm filter, tools), `palm.ts`, `scribble.ts`, `grouping.ts`, `shapes.ts`, `ruler.ts`.
- `src/notebook/` — notebook screen, page view, `ObjectLayer`/`ObjectBar` (text boxes, pictures), tool palette + specs, pages sidebar (hold menu, + button), diagnostics overlay.
- `src/db/` — Dexie schema v2 (`objects`), repository (all structural edits), backup, `image.ts` (bytes ⇄ Blob).
- Strokes are vector in page units; objects are positioned in page units and scale with the page.

## Honest limits of a web app (not PencilKit)
No ink prediction (some extra lag vs PencilKit); no system tool palette or system Scribble (ours is custom); Pencil tilt in Safari unverified; palm rejection is software; iOS has no File System Access API (backups go through the share sheet/Files). Hand-written scribble detection is heuristic: a very neat zig-zag drawn over existing ink *is* a scribble, and rows of w/m written over existing ink could in theory look like one — it only erases when it actually crosses ink, always as one undoable step, and can be tuned or switched off in Settings.

## Known issues / follow-ups
- No drag-to-reorder for pages yet (Move Up/Down in the page menu works). Page thumbnails show ink but not text boxes/pictures yet.
- Text boxes resize in width (height follows the text); rotation of objects isn't exposed yet.
- WebKit browser tests occasionally need their retry under heavy load (a hang that passes on rerun) — not seen in logic tests.
- Undo history is per session.

## Next (waiting for approval)
Please test on the iPad using `SETUP_PWA.md` §5 and tell me what works / what doesn't. After you approve, area **(2) Math engine + solver**.
