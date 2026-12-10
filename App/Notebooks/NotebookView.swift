import SwiftUI
import SwiftData
import NotebookLogic

/// Full-screen notebook: page sidebar (thumbnails, reorder, multi-select) + current page.
/// Phase 1 shows the paper only; the Pencil canvas is Phase 2.
struct NotebookView: View {
    @Bindable var notebook: Notebook
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var selectedID: UUID?
    @State private var showSidebar = true
    @State private var editMode: EditMode = .inactive
    @State private var multiSelection = Set<UUID>()
    @State private var settingsPage: Page?
    @State private var renamePage: Page?
    @State private var renameText = ""
    @State private var pendingDelete: [Page] = []
    @State private var movePages: [Page] = []

    private var pages: [Page] { notebook.sortedPages }
    private var currentIndex: Int? { pages.firstIndex { $0.id == selectedID } }
    private var current: Page? { currentIndex.map { pages[$0] } }

    var body: some View {
        NavigationStack {
            HStack(spacing: 0) {
                if showSidebar {
                    sidebar
                        .frame(width: 230)
                        .transition(.move(edge: .leading))
                    Divider()
                }
                pageArea
            }
            .navigationTitle(notebook.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { toolbar }
        }
        .onAppear {
            if selectedID == nil { selectedID = pages.first?.id }
            LibraryService.markOpened(notebook, in: context)
        }
        .sheet(item: $settingsPage) { PageSettingsSheet(page: $0) }
        .sheet(isPresented: Binding(get: { !movePages.isEmpty }, set: { if !$0 { movePages = [] } })) {
            MovePagesSheet(source: notebook, pages: movePages) { movePages = []; multiSelection = []; fixSelection() }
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
            "Delete \(pendingDelete.count) page\(pendingDelete.count == 1 ? "" : "s")?",
            isPresented: Binding(get: { !pendingDelete.isEmpty }, set: { if !$0 { pendingDelete = [] } })
        ) {
            Button("Delete", role: .destructive) {
                LibraryService.delete(pages: pendingDelete, from: notebook, in: context)
                pendingDelete = []; multiSelection = []; fixSelection()
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text(pendingDelete.count >= pages.count ? "A notebook always keeps at least one page, so one page will remain." : "This cannot be undone.")
        }
    }

    // MARK: Toolbar

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button { dismiss() } label: { Label("Library", systemImage: "chevron.left") }
        }
        ToolbarItem(placement: .topBarLeading) {
            Button { withAnimation(.snappy) { showSidebar.toggle() } } label: { Label("Pages", systemImage: "sidebar.leading") }
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button { go(-1) } label: { Label("Previous Page", systemImage: "chevron.up") }
                .disabled((currentIndex ?? 0) == 0)
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button { go(1) } label: { Label("Next Page", systemImage: "chevron.down") }
                .disabled((currentIndex ?? 0) >= pages.count - 1)
        }
        ToolbarItem(placement: .topBarTrailing) {
            if let page = current {
                Button { page.isBookmarked.toggle(); LibraryService.save(context) } label: {
                    Label("Bookmark", systemImage: page.isBookmarked ? "bookmark.fill" : "bookmark")
                }
            }
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button { settingsPage = current } label: { Label("Paper", systemImage: "doc.richtext") }
        }
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                Button { addPage(after: current) } label: { Label("Page After Current", systemImage: "plus.rectangle.on.rectangle") }
                Button { addPage(after: pages.last) } label: { Label("Page at End", systemImage: "plus.rectangle") }
                Menu("New Page With Template") {
                    ForEach(PageTemplateKind.allCases) { kind in
                        Button { addPage(after: current, template: kind) } label: { Label(kind.label, systemImage: kind.symbolName) }
                    }
                }
            } label: { Label("Add Page", systemImage: "plus") }
        }
    }

    // MARK: Sidebar

    private var sidebar: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Pages (\(pages.count))").font(.headline)
                Spacer()
                Button(editMode.isEditing ? "Done" : "Select") {
                    withAnimation { editMode = editMode.isEditing ? .inactive : .active }
                    multiSelection = []
                }
                .font(.subheadline)
            }
            .padding(.horizontal, 14).padding(.vertical, 10)

            List(selection: $multiSelection) {
                ForEach(Array(pages.enumerated()), id: \.element.id) { index, page in
                    PageRow(page: page, position: index + 1, isCurrent: page.id == selectedID)
                        .contentShape(Rectangle())
                        .onTapGesture { if !editMode.isEditing { selectedID = page.id } }
                        .listRowBackground(page.id == selectedID && !editMode.isEditing ? Color.accentColor.opacity(0.12) : Color.clear)
                        .contextMenu { rowMenu(page) }
                        .tag(page.id)
                }
                .onMove { source, destination in
                    LibraryService.reorderPages(in: notebook, from: source, to: destination, context: context)
                }
            }
            .listStyle(.plain)
            .environment(\.editMode, $editMode)

            if editMode.isEditing {
                let chosen = pages.filter { multiSelection.contains($0.id) }
                HStack {
                    Button { for p in chosen { _ = LibraryService.duplicate(page: p, in: context) }; multiSelection = [] } label: { Image(systemName: "plus.square.on.square") }
                    Button { movePages = chosen } label: { Image(systemName: "folder") }
                    Spacer()
                    Button(role: .destructive) { pendingDelete = chosen } label: { Image(systemName: "trash") }
                }
                .disabled(chosen.isEmpty)
                .padding(12)
                .background(.bar)
            }
        }
        .background(Color(.secondarySystemBackground))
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
        Button(role: .destructive) { pendingDelete = [page] } label: { Label("Delete", systemImage: "trash") }
    }

    // MARK: Page area

    private var pageArea: some View {
        ZStack {
            Color(.systemGray5).ignoresSafeArea()
            if let page = current {
                ScrollView {
                    VStack(spacing: 10) {
                        PageBackgroundView(page: page)
                            .padding(24)
                            .frame(maxWidth: 820)
                        Text("Page \((currentIndex ?? 0) + 1) of \(pages.count) · \(page.template.label)")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity)
                }
            } else {
                ContentUnavailableView("No page selected", systemImage: "doc")
            }
        }
    }

    // MARK: Actions

    private func go(_ delta: Int) {
        guard let i = currentIndex else { return }
        let target = min(max(i + delta, 0), pages.count - 1)
        selectedID = pages[target].id
    }

    private func addPage(after: Page?, template: PageTemplateKind? = nil) {
        let page = LibraryService.addPage(to: notebook, after: after, template: template, in: context)
        selectedID = page.id
    }

    private func fixSelection() {
        if current == nil { selectedID = pages.first?.id }
    }
}

private struct PageRow: View {
    let page: Page
    let position: Int
    let isCurrent: Bool

    var body: some View {
        HStack(spacing: 12) {
            PageBackgroundView(page: page, showsBorder: false)
                .frame(width: 54)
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
