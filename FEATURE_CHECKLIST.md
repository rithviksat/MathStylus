# Feature Checklist (from the Master Prompt)

Legend: `[ ]` not started · `[~]` code written, NOT yet verified (not compiled/tested) · `[x]` implemented AND tested
Rule: an item is only `[x]` after it is verified. Logic items are verified by CI (`swift test`); on-device items need the user's confirmation, recorded in PROJECT_STATUS.md.

Phase tags: P1 Foundation · P2 Pencil · P3 Scribble/Handwriting · P4 Math intelligence · P5 Advanced math · P6 Study · P7 Documents · P8 Polish

## §5 Dashboard & folders (P1)
- [~] Create / rename / delete folders
- [~] Move folders (cycle prevention is unit-tested in logic package → still `[~]` until UI verified)
- [~] Nested folders
- [~] Create / rename / delete / duplicate / move notebooks
- [~] Pin notebooks and folders
- [~] Search notebooks, folders, page titles
- [ ] Search recognized handwriting / math / study material (P3/P4/P6)
- [~] Recently opened / recently edited
- [~] Sort by name / created / modified (sorting logic unit-tested)
- [~] Custom cover colors, cover images, folder icons
- [~] Empty-state views
- [~] Auto-save, persistence across relaunch (needs on-device check)

## §6 Notebook & pages (P1)
- [~] Create / delete / duplicate / rename / reorder / move pages, insert between, navigate, multi-select
- [~] Page delete bug fixed: ID-based deletion with confirmation (logic + SwiftData tests written; confirm on iPad)
- [ ] Export single page / whole notebook (P7)
- [~] Templates: blank, lined, grid, dotted, Cornell, graph, math grid, worksheet
- [~] Custom paper color, grid color, spacing, page size, margins
- [~] Reusable custom presets
- [~] Change template without losing handwriting (appearance fields only; drawing untouched)

## §7 Pencil engine (P2)  — code written in v0.2.0, none verified on device yet
- [~] PencilKit canvas, finger pan/zoom, palm rejection (Pencil-only drawing policy), pinch zoom, large pages, continuous vertical page scrolling
- [~] Pen styles/colors/thickness/opacity (PKToolPicker: pen, marker, pencil, + more), recent colors (picker)
- [ ] Favorite pen presets (app-level, beyond picker)
- [~] Highlighter (marker) · Eraser stroke + pixel (PKToolPicker) · Lasso (PKToolPicker: move/resize/rotate/copy/cut/paste/duplicate/delete/recolor) · Ruler
- [~] Laser pointer (own overlay, color + size, fade-out, never saved)
- [~] Undo / redo (toolbar buttons + picker)
- [~] Persistent drawing storage (debounced, off-main-thread serialization)
- [~] Page thumbnails show real handwriting
- [ ] Shapes · Straight lines · Arrows (snap-to-shape)
- [ ] Text, image, equation insertion · Selection tool · Hand tool (finger already pans)

## §8 Scribble-to-Erase (P3, REQUIRED)
- [ ] Scribble detection (zigzag classification vs normal writing)
- [ ] Stroke-intersection target selection (not bounding box); word/sentence/expression/drawing grouping
- [ ] Multi-object erase · Immediate undo · Uncertain → don't erase
- [ ] Settings: enable, word/sentence/expression/intersected-only, sensitivity, min movement, auto grouping

## §9 Handwriting → text (P3)
- [ ] Vision recognition · Live mode (debounced) · Convert-on-selection · Confirm/undo/restore original
- [ ] Font system, size, color, bold/italic, alignment, default font, editable text
- [ ] Math-specific recognition (fractions, exponents, subscripts, roots, Greek, symbols) with correction UI

## §10 Math detection & bubble (P4)
- [ ] Region detection, stroke grouping, structured representation, incomplete-expression detection, caching
- [ ] Floating bubble (one per expression, dismissible, movable, can be disabled)
- [ ] Actions: Solve, Explain, Formula, Check answer, Concept, Practice, Graph, Copy
- [ ] Manual selection when auto-detect fails

## §11 Math engine (P4 → P5; pure Swift package, CI-tested)
- [ ] Parser, order of operations, invalid detection, exact vs approximate
- [ ] Arithmetic, fractions, decimals, percentages, ratios, exponents, roots
- [ ] Algebra: simplify, expand, factor, linear, quadratic, systems, inequalities, polynomials, algebraic fractions
- [ ] Trig: functions, inverses, identities, deg/rad, equations
- [ ] Calculus: limits, derivatives (power/chain/product/quotient), integrals, applications
- [ ] Statistics: mean/median/mode/variance/stdev, probability, distributions
- [ ] Matrices: +, −, ×, determinant, inverse, transpose
- [ ] Solution verification / answer checking

## §12 Step-by-step solutions (P4)
- [ ] Solution inserted under handwriting or as separate card; movable, resizable, editable, removable, collapsible, duplicatable

## §13 Word problems (P4, incremental)
- [ ] Given/unknown/formula extraction · explain · solve · check · practice · ask-for-clarification fallback

## §14 Local AI tutor (P6, additive)
- [ ] Deterministic tutor modes: Explain, Hint, Step-by-step, Practice, Check, Study
- [ ] Optional small local LLM (feasibility evaluated; never required)

## §15 Graphing (P5)
- [ ] Multi-function graphs, zoom/pan, intersections, roots/intercepts, trace, customization, insert/move/resize/duplicate/delete/export

## §16 Geometry (P5)
- [ ] Shape recognition (circle/triangle/rectangle/polygon), measurements, labels, formulas, manual correction

## §17 Equation editor (P5)
- [ ] Fractions, roots, exponents, integrals, sums, matrices, Greek, limits; edit/copy/paste/move/resize/insert; from handwriting

## §18 Scientific calculator (P5)
- [ ] Full scientific functions, deg/rad, history, insert result into notebook

## §19 PDF & images (P7)
- [ ] PDF/image/worksheet import, annotate, highlight, erase, export annotated PDF, Vision OCR, preserve originals

## §20 Study system (P6)
- [ ] Flashcards, practice generator, quizzes, study guides, progress tracking

## §21 Productivity (P7)
- [ ] Page thumbnails (~ basic version in P1) · bookmarks (~ basic in P1) · export/share sheet · full settings

## §22–23 Storage, privacy, performance (P1 → P8)
- [~] Local SwiftData store, no accounts/servers
- [ ] Backup / export / recovery from interrupted saves (P7)
- [ ] Background recognition pipeline with caching; canvas never blocked (P2–P4)
- [ ] Performance + memory testing on device (P8)

## §28 Installation (P0)
- [~] Windows-only build/install guide (SETUP_NO_MAC.md) — to be validated by the user
