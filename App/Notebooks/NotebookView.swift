import SwiftUI
import SwiftData
import NotebookLogic

/// What the user asked to delete. Carries stable page IDs (never array positions) and is captured by value
/// into the alert, so dismissing the alert can't change which pages get deleted.
struct PageDeleteRequest: Identifiable {
    let id = UUID()
    let pageIDs: Set<UUID>
    let positions: [Int] // 1-based, only for the message

    var title: String { positions.count == 1 ? "Delete Page \(positions[0])?" : "Delete \(positions.count) Pages?" }
    var message: String {
        positions.count == 1
            ? "Page \(positions[0]) and everything written on it will be permanently deleted. Your other pages are not affected."
            : "Pages \(positions.map(String.init).joined(separator: ", ")) and everything written on them will be permanently deleted."
    }
}

/// Full-screen notebook: page sidebar + continuously scrolling PencilKit pages.
struct NotebookView: View {
    @Bindable var notebook: Notebook
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage(PrefKey.fingerDrawing) private var fingerDrawing = false

    @State private var controller = NotebookCanvasController()
    @State private var showSidebar = true
    @State private var editMode: EditMode = .inactive
    @State private var multiSelection = Set<UUID>()
    @State private var settingsPage: Page?
    @State private var renamePage: Page?
    @State private var renameText = ""
    @State private var deleteRequest: PageDeleteRequest?
    @State private var showKeepOnePage = false
    @State private var movePages: [Page] = []

    private var pages: [Page] { notebook.sortedPages }
    private var currentPage: Page? { pages.first { $0.id == controller.currentPageID } }
    private var currentPosition: Int { (pages.firstIndex { $0.id == controller.currentPageID } ?? 0) + 1 }

    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width >= 900
            HStack(spacing: 0) {
                if showSidebar && wide {
                    sidebar.frame(width: 250)
                    Divider()
                }
                ZStack(alignment: .leading) {
                    Color(.secondarySystemBackground).ignoresSafeArea()
                    NotebookCanvasView(
                        specs: pages.map { PageSpec(id: $0.id, appearance: PageAppearance($0)) },
                        controller: controller,
                        fingerDrawing: fingerDrawing
                    )
                    .ignoresSafeArea(edges: .bottom)
                    if showSidebar && !wide {
                        sidebar
                            .frame(width: 250)
                            .background(.regularMaterial)
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .shadow(color: .black.opacity(0.18), radius: 16, x: 4, y: 6)
                            .padding(10)
                            .transition(.move(edge: .leading).combined(with: .opacity))
                    }
                }
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) { topBar }
        .animation(.snappy(duration: 0.28), value: showSidebar)
        .onAppear(perform: setUp)
        .onDisappear { controller.flushAll() }
        .onChange(of: scenePhase) { _, phase in if phase != .active { controller.flushAll() } }
        .sheet(item: $settingsPage) { PageSettingsSheet(page: $0) }
        .sheet(isPresented: Binding(get: { !movePages.isEmpty }, set: { if !$0 { movePages = [] } })) {
            MovePagesSheet(source: notebook, pages: movePages) { movePages = []; multiSelection = []; keepSelectionValid() }
        }
        .alert("Rename Page", isPresented: Binding(get: { renamePage != nil }, set: { if !$0 { renamePage = nil } })) {
            TextField("Page name", text: $renameText)
            Button("Save") {
                renamePage?.title = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
                renamePage?.touch()
                LibraryService.save(context)
            }
            Button("Cancel", role: .cancel) {}
        }
        .alert(
            deleteRequest?.title ?? "",
            isPresented: Binding(get: { deleteRequest != nil }, set: { if !$0 { deleteRequest = nil } }),
            presenting: deleteRequest
        ) { request in
            Button("Delete", role: .destructive) { performDelete(request) }
            Button("Cancel", role: .cancel) {}
        } message: { request in
            Text(request.message)
        }
        .alert("A notebook needs at least one page", isPresented: $showKeepOnePage) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Add another page first, or delete the whole notebook from the library.")
        }
    }

    // MARK: Setup

    private func setUp() {
        controller.loadData = { id in notebook.pages.first { $0.id == id }?.drawingData }
        controller.saveData = { id, data in
            // Ignore pages that no longer exist (e.g. deleted while a save was pending).
            guard let page = notebook.pages.first(where: { $0.id == id }) else { return }
            page.drawingData = data
            page.touch()
            LibraryService.save(context)
        }
        if controller.currentPageID == nil { controller.currentPageID = pages.first?.id }
        LibraryService.markOpened(notebook, in: context)
    }

    private func keepSelectionValid() {
        if currentPage == nil, let first = pages.first { controller.scrollTo(first.id, animated: false) }
    }

    // MARK: Top bar

    private var topBar: some View {
        HStack(spacing: 2) {
            IconButton(systemName: "chevron.left", label: "Back to Library") {
                controller.flushAll()
                dismiss()
            }
            IconButton(systemName: "sidebar.leading", label: "Show pages", isOn: showSidebar) { showSidebar.toggle() }

            Spacer(minLength: 8)
            VStack(spacing: 1) {
                Text(notebook.title).font(.system(.subheadline, design: .default).weight(.semibold)).lineLimit(1)
                Text("Page \(currentPosition) of \(pages.count)").font(.caption2).foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)

            IconButton(systemName: "arrow.uturn.backward", label: "Undo") { controller.undo() }
                .opacity(controller.canUndo ? 1 : 0.35).disabled(!controller.canUndo)
            IconButton(systemName: "arrow.uturn.forward", label: "Redo") { controller.redo() }
                .opacity(controller.canRedo ? 1 : 0.35).disabled(!controller.canRedo)
            barDivider
            IconButton(systemName: "pencil.tip.crop.circle", label: "Writing tools", isOn: controller.toolPaletteVisible && !controller.laserEnabled) {
                if controller.laserEnabled { controller.setLaser(false) }
                controller.setToolPalette(visible: !controller.toolPaletteVisible)
            }
            IconButton(systemName: "cursorarrow.rays", label: "Laser pointer", isOn: controller.laserEnabled) {
                controller.setLaser(!controller.laserEnabled)
            }
            if controller.laserEnabled { laserMenu }
            barDivider
            Menu {
                Button { addPage(after: currentPage) } label: { Label("Page After Current", systemImage: "plus.rectangle.on.rectangle") }
                Button { addPage(after: pages.last) } label: { Label("Page at End", systemImage: "plus.rectangle") }
                Menu("New Page With Template") {
                    ForEach(PageTemplateKind.allCases) { kind in
                        Button { addPage(after: currentPage, template: kind) } label: { Label(kind.label, systemImage: kind.symbolName) }
                    }
                }
            } label: { barIcon("plus", label: "Add page") }
            IconButton(systemName: currentPage?.isBookmarked == true ? "bookmark.fill" : "bookmark", label: "Bookmark page", isOn: currentPage?.isBookmarked == true) {
                currentPage?.isBookmarked.toggle()
                LibraryService.save(context)
            }
            IconButton(systemName: "doc.richtext", label: "Paper settings") { settingsPage = currentPage }
            Menu {
                Button(role: .destructive) { requestDelete([controller.currentPageID].compactMap { $0 }) } label: {
                    Label("Delete Page \(currentPosition)…", systemImage: "trash")
                }
                Toggle(isOn: $fingerDrawing) { Label("Draw with Finger", systemImage: "hand.draw") }
            } label: { barIcon("ellipsis.circle", label: "More") }
        }
        .padding(.horizontal, 10).padding(.vertical, 4)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
    }

    private var barDivider: some View {
        Rectangle().fill(Color.hairline).frame(width: 1, height: 22).padding(.horizontal, 4)
    }

    private func barIcon(_ name: String, label: String) -> some View {
        Image(systemName: name)
            .font(.system(size: 17, weight: .medium))
            .frame(width: 40, height: 40)
            .foregroundStyle(Color.primary)
            .contentShape(Rectangle())
            .accessibilityLabel(label)
    }

    private var laserMenu: some View {
        Menu {
            Section("Color") {
                ForEach([("Red", "#FF3B30"), ("Green", "#30D158"), ("Blue", "#0A84FF"), ("Yellow", "#FFD60A"), ("Purple", "#BF5AF2")], id: \.1) { name, hex in
                    Button { controller.laserColorHex = hex; controller.updateLaserStyle() } label: {
                        Label(name, systemImage: controller.laserColorHex == hex ? "checkmark.circle.fill" : "circle.fill")
                    }
                }
            }
            Section("Size") {
                ForEach([("Fine", 4.0), ("Medium", 7.0), ("Bold", 12.0)], id: \.0) { name, width in
                    Button { controller.laserWidth = width; controller.updateLaserStyle() } label: {
                        Label(name, systemImage: controller.laserWidth == width ? "checkmark" : "circle")
                    }
                }
            }
        } label: {
            Circle().fill(Color(hex: controller.laserColorHex)).frame(width: 18, height: 18)
                .frame(width: 36, height: 40)
                .accessibilityLabel("Laser pointer style")
        }
    }

    // MARK: Sidebar

    private var sidebar: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Pages").font(.headline)
                Text("\(pages.count)").font(.subheadline).foregroundStyle(.secondary)
                Spacer()
                Button(editMode.isEditing ? "Done" : "Select") {
                    withAnimation { editMode = editMode.isEditing ? .inactive : .active }
                    multiSelection = []
                }
                .font(.subheadline.weight(.medium))
            }
            .padding(.horizontal, 16).padding(.vertical, 12)

            List(selection: $multiSelection) {
                ForEach(Array(pages.enumerated()), id: \.element.id) { index, page in
                    PageRow(page: page, position: index + 1, isCurrent: page.id == controller.currentPageID)
                        .contentShape(Rectangle())
                        .onTapGesture { if !editMode.isEditing { controller.scrollTo(page.id) } }
                        .listRowBackground(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .fill(page.id == controller.currentPageID && !editMode.isEditing ? Color.accentColor.opacity(0.14) : Color.clear)
                                .padding(.horizontal, 6)
                        )
                        .listRowSeparator(.hidden)
                        .contextMenu { rowMenu(page) }
                        .tag(page.id)
                }
                .onMove { source, destination in
                    LibraryService.reorderPages(in: notebook, from: source, to: destination, context: context)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .environment(\.editMode, $editMode)

            if editMode.isEditing {
                HStack(spacing: 6) {
                    let chosen = pages.filter { multiSelection.contains($0.id) }
                    IconButton(systemName: "plus.square.on.square", label: "Duplicate selected pages") {
                        for p in chosen { _ = LibraryService.duplicate(page: p, in: context) }
                        multiSelection = []
                    }
                    IconButton(systemName: "folder", label: "Move selected pages") { movePages = chosen }
                    Spacer()
                    IconButton(systemName: "trash", label: "Delete selected pages") { requestDelete(chosen.map(\.id)) }
                }
                .disabled(multiSelection.isEmpty)
                .opacity(multiSelection.isEmpty ? 0.4 : 1)
                .padding(8)
                .background(.bar)
            }
        }
        .background(Color(.systemBackground))
    }

    @ViewBuilder private func rowMenu(_ page: Page) -> some View {
        Button { renameText = page.title; renamePage = page } label: { Label("Rename", systemImage: "pencil") }
        Button { _ = LibraryService.duplicate(page: page, in: context) } label: { Label("Duplicate", systemImage: "plus.square.on.square") }
        Button { addPage(after: page) } label: { Label("Insert Page After", systemImage: "plus.rectangle.on.rectangle") }
        Button { page.isBookmarked.toggle(); LibraryService.save(context) } label: {
            Label(page.isBookmarked ? "Remove Bookmark" : "Bookmark", systemImage: "bookmark")
        }
        Button { settingsPage = page } label: { Label("Paper Settings", systemImage: "doc.richtext") }
        Button { movePages = [page] } label: { Label("Move to Notebook…", systemImage: "folder") }
        Divider()
        Button(role: .destructive) { requestDelete([page.id]) } label: { Label("Delete Page…", systemImage: "trash") }
    }

    // MARK: Actions

    private func addPage(after: Page?, template: PageTemplateKind? = nil) {
        let page = LibraryService.addPage(to: notebook, after: after, template: template, in: context)
        controller.scrollTo(page.id)
    }

    /// Builds the confirmation from the exact IDs passed in. Nothing here looks at the current selection.
    private func requestDelete(_ ids: [UUID]) {
        let idSet = Set(ids)
        let ordered = pages
        let positions = ordered.enumerated().filter { idSet.contains($0.element.id) }.map { $0.offset + 1 }
        guard !positions.isEmpty else { return }
        guard idSet.count < ordered.count else { showKeepOnePage = true; return }
        deleteRequest = PageDeleteRequest(pageIDs: idSet, positions: positions)
    }

    private func performDelete(_ request: PageDeleteRequest) {
        let viewing = controller.currentPageID
        controller.discard(request.pageIDs)
        let result = LibraryService.deletePages(ids: request.pageIDs, from: notebook, selected: viewing, in: context)
        multiSelection = []
        switch result {
        case .success(let plan):
            if plan.nextSelection != viewing { controller.scrollTo(plan.nextSelection, animated: false) }
        case .failure(.wouldDeleteAllPages):
            showKeepOnePage = true
        case .failure(.nothingToDelete):
            break
        }
        if pages.count <= 1 { editMode = .inactive }
    }
}

private struct PageRow: View {
    let page: Page
    let position: Int
    let isCurrent: Bool

    var body: some View {
        HStack(spacing: 12) {
            PageThumbnail(page: page, width: 56)
                .frame(width: 56)
            VStack(alignment: .leading, spacing: 2) {
                Text(page.displayTitle(position: position)).font(.subheadline.weight(isCurrent ? .semibold : .regular)).lineLimit(1)
                Text(page.template.label).font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            if page.isBookmarked { Image(systemName: "bookmark.fill").font(.caption).foregroundStyle(.tint) }
        }
        .padding(.vertical, 4)
    }
}

struct MovePagesSheet: View {
    let source: Notebook
    let pages: [Page]
    let onDone: () -> Void

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \Notebook.title) private var notebooks: [Notebook]

    var body: some View {
        NavigationStack {
            List(notebooks.filter { $0.id != source.id }) { nb in
                Button {
                    LibraryService.move(pages: pages, from: source, to: nb, in: context)
                    onDone(); dismiss()
                } label: { Label(nb.title, systemImage: "book.closed") }
            }
            .overlay { if notebooks.count <= 1 { ContentUnavailableView("No other notebooks", systemImage: "book.closed", description: Text("Create another notebook first.")) } }
            .navigationTitle("Move \(pages.count) Page\(pages.count == 1 ? "" : "s") To")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
        .presentationDetents([.medium])
    }
}
