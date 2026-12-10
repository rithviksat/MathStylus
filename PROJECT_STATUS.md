# PROJECT_STATUS

_Last updated: 2026-12-09 — end of Phase 1 code-writing session_

## Honest summary
Phase 1 source code is written but has **never been compiled or run**. This Windows PC has no Swift/Xcode, so nothing is verified yet. The first real verification will be the GitHub Actions run (unit tests + iOS compile). Until that is green, Phase 1 is NOT complete and Phase 2 must not start.

## Environment facts
- Dev machine: Windows 11, no Mac. Free Apple ID. Target: iPad 10th gen (A14, 4 GB), Apple Pencil 1st gen, iPadOS 18+.
- Build path: GitHub Actions (macOS runner, public repo, source only) → unsigned IPA → Sideloadly/AltStore on Windows. See SETUP_NO_MAC.md.
- Deployment target: iOS 17.0 (SwiftData). Free-signing limits: 7-day expiry, 3 apps, no iCloud/CloudKit.

## Completed (verified)
- Nothing yet.

## In progress — Phase 1 (code written, unverified)
See `[~]` items in FEATURE_CHECKLIST.md.

## Not started
Phases 2–8 (see roadmap in FEATURE_CHECKLIST.md).

## Architecture decisions
- XcodeGen (`project.yml`) generates the Xcode project in CI; no hand-edited `.pbxproj`.
- Pure logic lives in the Swift package `Packages/NotebookLogic` (sorting, folder-cycle rules, page ordering, naming, hex colors, template geometry) so it is unit-tested by `swift test` in CI. Future math engine, scribble geometry, word-problem logic follow the same pattern (separate packages).
- SwiftData models: `Folder` (nested via `parent`/`subfolders`), `Notebook`, `Page`. `Page.drawingData` (external storage) is reserved for PKDrawing in Phase 2; paper settings are separate fields so changing a template never touches handwriting.
- All structural edits go through `LibraryService` (single place for rules: min 1 page, cycle prevention, renumbering).
- `PageBackgroundView` draws from `TemplateGeometry` so thumbnails/page/(later) PDF export share one source of truth.
- Dialogs raised through an `@Observable AppRouter` in the environment; sheets/alerts are attached once in `RootView`.
- Custom paper presets stored in UserDefaults (JSON) — local only.

## Files created
- `MathNotebook/project.yml`, `.gitignore`, `.github/workflows/build.yml`
- `Packages/NotebookLogic/` — `Package.swift`, `Sorting.swift`, `Rules.swift`, `TemplateGeometry.swift`, `NotebookLogicTests.swift`
- `App/App/` — `MathStylusApp.swift`, `RootView.swift`, `AppRouter.swift`
- `App/Core/Theme.swift`
- `App/Models/` — `Folder.swift`, `Notebook.swift`, `Page.swift`
- `App/Persistence/LibraryService.swift`
- `App/Dashboard/` — `HomeView.swift`, `SearchResultsView.swift`
- `App/Folders/` — `LibraryView.swift`, `FolderEditorSheet.swift`, `MoveDestinationSheet.swift`
- `App/Notebooks/` — `NotebookView.swift`, `NotebookEditorSheet.swift`
- `App/Pages/` — `PagePreset.swift`, `PageSettingsSheet.swift`
- `App/Settings/SettingsView.swift`
- `App/SharedComponents/` — `PageBackgroundView.swift`, `Tiles.swift`
- Docs: `FEATURE_CHECKLIST.md`, `PROJECT_STATUS.md`, `SETUP_NO_MAC.md`

## Files modified
- None (greenfield).

## Known bugs / risks
- Unknown compile errors are likely: code was written without a compiler. Expect a fix round after the first CI run.
- No app icon yet. No page content/canvas yet (Phase 2) — the page view shows paper only.
- Cannot test Apple Pencil feel from Windows; every Pencil item will be "implemented, unverified on device" until the user confirms.
- SwiftData store is not yet migrated/versioned; backup/recovery planned for Phase 7.

## Hardware limitations (documented, nothing dropped)
- 4 GB RAM: one model in memory at a time; any local LLM must be ≤ ~1.5B params 4-bit and optional (Phase 6).
- Apple Pencil 1: pressure + tilt via PencilKit; no hover, squeeze, or double-tap.
- No Apple Foundation Models / Apple Intelligence on A14.
- Free signing: weekly re-install, no iCloud sync.

## Testing results
- Logic unit tests written (sorting, cycles, ordering, naming, hex, 8 template geometries). **Not yet run.**

## Remaining tasks (next steps)
1. User: create GitHub repo, push `MathNotebook/` contents, run Actions (SETUP_NO_MAC.md step 3).
2. Send me the Actions logs (test + build). I fix compile/test failures until green.
3. Sideload IPA, verify Phase 1 on iPad (checklist in SETUP_NO_MAC.md step 6).
4. Only then mark Phase 1 `[x]` and start Phase 2 (Pencil canvas).
