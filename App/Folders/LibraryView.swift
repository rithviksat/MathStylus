import SwiftUI
import SwiftData
import NotebookLogic

/// Browses one folder level (nil = root): subfolders and notebooks, sortable.
struct LibraryView: View {
    let folder: Folder?

    @Environment(AppRouter.self) private var router
    @Query private var allFolders: [Folder]
    @Query private var allNotebooks: [Notebook]
    @AppStorage(PrefKey.sortOption) private var sortRaw = SortOption.modified.rawValue

    private var sort: SortOption { SortOption(rawValue: sortRaw) ?? .modified }

    private var folders: [Folder] {
        let level = allFolders.filter { $0.parent?.id == folder?.id }
        return Sorting.sort(level, by: sort, name: { $0.name }, created: { $0.createdAt }, modified: { $0.modifiedAt }, pinned: { $0.isPinned })
    }

    private var notebooks: [Notebook] {
        let level = allNotebooks.filter { $0.folder?.id == folder?.id }
        return Sorting.sort(level, by: sort, name: { $0.title }, created: { $0.createdAt }, modified: { $0.modifiedAt }, pinned: { $0.isPinned })
    }

    var body: some View {
        ScrollView {
            if folders.isEmpty && notebooks.isEmpty {
                EmptyLibraryView(isRoot: folder == nil, folder: folder).padding(.top, 60)
            } else {
                VStack(alignment: .leading, spacing: 30) {
                    if !folders.isEmpty {
                        SectionHeader(title: "Folders", trailing: "\(folders.count)")
                        LazyVGrid(columns: tileColumns, spacing: 22) {
                            ForEach(folders) { FolderTile(folder: $0) }
                        }
                    }
                    if !notebooks.isEmpty {
                        SectionHeader(title: "Notebooks", trailing: "\(notebooks.count)")
                        LazyVGrid(columns: tileColumns, spacing: 26) {
                            ForEach(notebooks) { NotebookTile(notebook: $0) }
                        }
                    }
                }
                .padding(28)
                .frame(maxWidth: 1100).frame(maxWidth: .infinity)
                .animation(.snappy, value: folders.count + notebooks.count)
            }
        }
        .screenBackground()
        .navigationTitle(folder?.name ?? "Library")
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Menu {
                    Picker("Sort By", selection: $sortRaw) {
                        ForEach(SortOption.allCases, id: \.rawValue) { Text($0.label).tag($0.rawValue) }
                    }
                } label: { Label("Sort", systemImage: "arrow.up.arrow.down") }
                Button { router.sheet = .newFolder(parent: folder) } label: { Label("New Folder", systemImage: "folder.badge.plus") }
                Button { router.sheet = .newNotebook(folder: folder) } label: { Label("New Notebook", systemImage: "square.and.pencil") }
            }
        }
    }
}

struct EmptyLibraryView: View {
    let isRoot: Bool
    var folder: Folder? = nil
    @Environment(AppRouter.self) private var router

    var body: some View {
        EmptyStateView(
            symbol: "books.vertical",
            title: isRoot ? "Your library is empty" : "This folder is empty",
            message: "Create a notebook to start writing, or a folder to organize your subjects.",
            actionTitle: "New Notebook"
        ) { router.sheet = .newNotebook(folder: folder) }
    }
}
