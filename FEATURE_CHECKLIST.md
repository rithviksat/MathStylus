# Feature Checklist (master prompt → PWA)

Legend: `[x]` implemented AND automatically tested · `[~]` implemented, not fully tested / needs iPad confirmation · `[ ]` not started
Nothing is removed from scope. See PROJECT_STATUS.md for what each test level means.

## Notebook system (Phase 1)
- [x] Folders: create, rename, recolor/icon, nested, pin, move (cycle-safe), delete (cascade + warning)
- [x] Notebooks: create, rename, cover color, pin, duplicate, move, delete
- [~] Cover photo, search (titles/pages), sort name/created/modified, recents, favorites, empty states
- [x] Pages: add after / at end / with template, duplicate, rename, bookmark, move to other notebook, multi-select
- [x] **Delete page by stable ID with named confirmation; never deletes the last page; other pages and ink untouched**
- [~] Reorder pages (menu Move Up/Down works; drag-reorder not built)
- [x] Templates: blank, lined, grid, dotted, Cornell, graph, math grid, worksheet; paper/grid color, spacing, size, margins
- [x] Changing paper keeps handwriting · [~] custom presets, apply paper to all pages
- [x] Autosave, restore after reload, offline after first load · [x] backup export, restore (atomic) · [~] backup via iPad share sheet
- [ ] Export page/notebook to PDF or image · [ ] page thumbnails/quick switcher beyond sidebar · [ ] custom cover image crop

## Ink engine (Phase 2)
- [x] Pen, pencil, highlighter with pressure-shaped strokes; colors, size, opacity; recent colors; favorites (presets)
- [x] Eraser (whole stroke) with undo · [~] partial/pixel eraser (geometry tested, UI not)
- [x] Lasso: select, delete, undo · [~] move / resize / rotate, copy / cut / paste / duplicate / recolor
- [x] Undo / redo (across pages, grouped drags) · [x] ink saved per page, loaded lazily
- [x] Pencil draws, finger/palm does not · [~] finger navigation: pan, inertia, pinch, double-tap zoom · [~] laser pointer
- [x] Continuous vertical pages, only nearby pages mounted · [~] crisp ink while zoomed
- [ ] Shapes, straight lines, arrows, ruler · [ ] text boxes · [ ] image insertion · [ ] equation insertion

## Scribble-to-Erase (Phase 3, REQUIRED)  — [ ] all
Zigzag detection, stroke-intersection targeting (not bounding box), word/sentence/expression/drawing grouping, uncertain → don't erase, undo, settings (enable, word/sentence/expression/intersected-only, sensitivity, min movement, auto-grouping).

## Handwriting → text (Phase 3) — [ ] all
Live and on-selection conversion, restore original, fonts/size/color/bold/italic/alignment, default font, editable text, math structure with correction UI.

## Math (Phases 4–6) — [ ] all
Detection + floating bubble (Solve, Explain, Formula, Check, Concept, Practice, Graph, Copy); engine (arithmetic, fractions, algebra, trig, calculus, statistics, matrices); step-by-step solution cards (movable, resizable, collapsible, duplicable); word problems; formula library; scientific calculator; equation editor; graphing; geometry.

## Study (Phase 7) — [ ] all
Flashcards (spaced repetition), practice generator, quizzes, study guides, progress, deterministic tutor modes, optional small local LLM (never required).

## Documents & extras (Phase 8) — [ ] all
PDF import/annotate/export, image import, OCR, notebook/page export, global search incl. recognized text, bookmarks view.

## Platform
- [x] Installable PWA build (manifest, icons, iPad splash screens, service worker, update prompt) · [~] verified install on iPad
- [x] CI: typecheck + unit + Chromium/WebKit browser tests + production build + Pages deploy (pipefail enforced)
- [~] Light/dark/system theme + accent color · [ ] accessibility audit · [ ] performance audit on iPad
