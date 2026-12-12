# PROJECT_STATUS — MathStylus PWA

_Last updated: 2026-12-11 — iPad test round 2 fixes built and tested on a PC; **waiting for your iPad test before area (2)**._

## What this is
MathStylus is an installable, offline-first Progressive Web App (Safari → Add to Home Screen). The old native Swift app is preserved at git tag `native-final`. Live site: https://rithviksat.github.io/MathStylus/ — setup and the iPad test list are in `SETUP_PWA.md`.

## Testing legend
- **Automated** = real test runs (numbers below). **Desktop browsers** = Chromium + WebKit (Safari's engine) on a PC with synthetic mouse / pen / touch events — strong evidence for logic and UI flow, but **not an iPad**: it says nothing about Pencil latency/pressure feel, real finger contact behaviour, or home-screen install quirks.
- **Needs iPad** = only you can confirm.

## Latest test results (local, before deploy)
- Unit tests (Vitest): **158 passed** — adds stroke stabilization (incl. "a fast diagonal stays straight"), scribble detection/targeting (24 cases), page paper/type changes.
- Browser tests (Playwright, Chromium + WebKit): **127 passed, 0 failed, 0 flaky, 7 skipped by design** — adds lost-pointer-up recovery, cancel/commit, rapid strokes, gap-between-pages, smoothing measurements, scribble variants, add-page paper copying, change page type (single + several pages), plus all earlier suites.

## What changed in this round (iPad test #2)
1. **Strokes randomly not writing — root cause found and fixed.** A new Pencil stroke was ignored whenever an earlier stroke was still marked "active"; one lost lift-off event therefore swallowed the next stroke (and only the stale stroke's own lift-off cleared it) — exactly "some strokes don't write, then others do". Now: a new pen-down finishes any stale stroke (**last pen wins**), `pointercancel` / lost capture / window-level lift-offs **commit what was drawn** instead of discarding it, strokes started in the gap between pages go to the nearest page, and a watchdog cleans up. The new tests reproduce the bug on the old code (5 of 7 failed) and pass now.
2. **Bumpy writing — stroke stabilization.** One-Euro filter (heavy smoothing when slow, responsive when fast) on position + pressure smoothing, line ends exactly where the pen lifted, live preview identical to the saved stroke. **Smoothing 0–100 %** (default 50 %) in the Pen options and Settings. A self-test found and fixed a flaw where fast diagonal strokes drifted off the true line.
3. **Scribble-to-Erase reliability.** Detection now works on an evenly resampled path (not event-rate dependent) and also accepts short/fast, looping and diagonal scribbles; it uses the **raw** pen samples (smoothing would round off the turnarounds — caught by the tests). It erases strokes the scribble crosses **or covers**, then completes a word once most of its strokes are going. A scribble that lands beside writing but touches nothing says so and stays ink. The diagnostics overlay explains each scribble ("3 of 4 sweeps needed", "5 crossed, 0 covered", …).
4. **New pages copy the paper of the page they follow** (never its handwriting); "Blank page (default paper)" is in the + menu. **Hold a page → Change Page Type…** (grid of paper types; keeps all writing and objects; Undo toast; works for several selected pages).

## Not verified (needs your iPad)
Pencil feel/latency and **how smooth the smoothed line feels** (tune with the Smoothing slider), whether any stroke is still skipped (the diagnostics overlay now logs "recovered stale stroke" etc.), scribble feel on your real handwriting (the overlay explains each decision), real finger contact sizes, palm behaviour with your hand, hold-to-snap timing, ruler dragging with a finger, text editing with the iPad keyboard, picture picker, PWA install and storage persistence.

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
