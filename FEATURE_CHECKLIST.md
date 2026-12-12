# Feature Checklist (master prompt → PWA)

Legend: `[x]` implemented AND automatically tested (unit and/or real-browser tests) · `[~]` implemented, needs iPad confirmation or only partly tested · `[ ]` not started
Nothing is removed from scope. "Automatically tested" means Chromium + WebKit on a PC; it never proves Apple Pencil feel. See PROJECT_STATUS.md.

Work order agreed with the user: **(1) Scribble + shapes/ruler/text/images (DONE, awaiting iPad test) → (2) Math engine + solver → (3) Handwriting→text + fonts → (4) Study tools + PDF/export.** Each area waits for the user's test and approval.

## Notebook system
- [x] Folders: create, rename, recolor/icon, nested, pin, move (cycle-safe), delete (cascade + warning)
- [x] Notebooks: create, rename, cover color, pin, duplicate, move, delete · [x] cover photo (stored as bytes)
- [~] Search (titles/pages), sort name/created/modified, recents, favorites, empty states
- [x] Pages: add a page with the **same paper as the page it follows** (button below the page list, top-bar +; caret menu: blank default paper / any paper type), duplicate (hold a page), rename, bookmark, move to another notebook, multi-select
- [x] **Change Page Type…** (hold a page, or several selected): lined/grid/dotted/… keeping all writing; undo
- [x] Page delete by stable ID with named confirmation; never deletes the last page; other pages and ink untouched
- [~] Reorder pages (Move Up/Down works; drag-reorder not built)
- [x] Templates (blank, lined, grid, dotted, Cornell, graph, math grid, worksheet), paper/grid color, spacing, size, margins · [x] changing paper keeps handwriting · [~] presets
- [x] Autosave, restore after reload, offline after first load · [x] backup export + atomic restore (v1 and v2 files) · [x] database upgrade keeps existing notebooks
- [ ] Export page/notebook to PDF or image · [ ] page quick switcher beyond the sidebar

## Pencil, touch and tools
- [x] Pen, pencil, highlighter with pressure-shaped strokes; colors, size, opacity, recent colors, presets
- [x] **Stroke smoothing / stabilization** (0–100 %, Pen options + Settings) · [~] how it feels on the Pencil
- [x] **Never loses a stroke**: lost lift-off / browser cancel / strokes started between pages are all recovered (committed)
- [x] Equipping a tool shows its name; current-tool pill; **double-tap a tool for its specifications**
- [x] Eraser: whole stroke · [~] part of stroke (geometry tested; UI path lightly tested)
- [x] Lasso select + delete + undo · [~] move / resize / rotate, copy / cut / paste / duplicate / recolor
- [x] Undo / redo across ink, shapes, text and images in one history
- [x] Pencil draws; finger/palm does not · [x] finger gestures (pan, pinch, double-tap) tested with realistic fingertip sizes on Chromium (real touch) and WebKit (synthetic) · **[~] confirm on the iPad**
- [x] **Palm / wrist rejection: Off / Standard / Strict** + input diagnostics overlay · [~] laser pointer
- [x] Straight lines, arrows, rectangle, ellipse, triangle (Shapes tool, exact geometry)
- [x] **Hold-to-snap**: hold the pen at the end of a rough circle/rectangle/triangle/line to clean it (undoable)
- [x] **Ruler**: movable/rotatable; strokes drawn along its edge are straightened
- [x] **Text boxes**: tap the page, type; move, resize, edit again, font/size/bold/italic/align/color, duplicate, delete, undo
- [x] **Pictures**: insert from photos/files, move, resize (keeps shape), duplicate, delete, undo
- [~] Pinch/double-tap zoom crispness on iPad · [ ] equation insertion

## Scribble-to-Erase (REQUIRED)
- [x] Detects a scribble (back-and-forth sweeps), not circles, underlines, ticks, W/cursive loops
- [x] Erases only strokes actually crossed; whole word / line / expression / drawing only when most of it is covered
- [x] Uncertain or nothing underneath → stays ordinary ink · [x] one-step Undo (button + toast)
- [x] Settings: on/off, what it erases, auto grouping, sensitivity, minimum length · [~] tuning on real handwriting (iPad)
- [x] Reliability round 2: resampled detection (fast/short/looping/diagonal scribbles), erases strokes crossed **or covered**, completes a word when most strokes go, explains misses (toast + diagnostics)

## Handwriting → text (area 3) — [ ] all
Live and on-selection conversion, restore original, fonts/size/color/bold/italic/alignment, default font, editable text, math structure with correction UI.

## Math (area 2, then recognition) — [ ] all
Math engine (arithmetic, fractions, algebra, trig, calculus, statistics, matrices), step-by-step solution cards, word problems, formula library, scientific calculator, equation editor, graphing, geometry, floating math bubble + handwritten-math recognition with correction UI.

## Study + documents (area 4) — [ ] all
Flashcards (spaced repetition), practice generator, quizzes, study guides, progress, deterministic tutor modes, optional small local LLM; PDF import/annotate/export, image OCR, notebook/page export, global search incl. recognized text.

## Platform
- [x] Installable PWA (manifest, icons, iPad splash screens, service worker, update prompt) · [~] verified install on iPad
- [x] CI: typecheck + unit + Chromium/WebKit browser tests + production build + Pages deploy (pipefail enforced)
- [~] Light/dark/system theme + accent color · [ ] accessibility audit · [ ] performance audit on iPad
