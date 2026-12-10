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
                EmptyLibraryView(isRoot: folder == nil)
                    .padding(.top, 80)
            } else {
                VStack(alignment: .leading, spacing: 28) {
                    if !folders.isEmpty {
                        SectionHeader(title: "Folders")
                        LazyVGrid(columns: tileColumns, spacing: 24) {
                            ForEach(folders) { FolderTile(folder: $0) }
                        }
                    }
                    if !notebooks.isEmpty {
                        SectionHeader(title: "Notebooks")
                        LazyVGrid(columns: tileColumns, spacing: 24) {
                            ForEach(notebooks) { NotebookTile(notebook: $0) }
                        }
                    }
                }
                .padding(24)
            }
        }
        .navigationTitle(folder?.name ?? "Library")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Picker("Sort By", selection: $sortRaw) {
                        ForEach(SortOption.allCases, id: \.rawValue) { Text($0.label).tag($0.rawValue) }
                    }
                } label: { Label("Sort", systemImage: "arrow.up.arrow.down") }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button { router.sheet = .newFolder(parent: folder) } label: { Label("New Folder", systemImage: "folder.badge.plus") }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button { router.sheet = .newNotebook(folder: folder) } label: { Label("New Notebook", systemImage: "square.and.pencil") }
            }
        }
    }
}

struct EmptyLibraryView: View {
    let isRoot: Bool
    @Environment(AppRouter.self) private var router

    var body: some View {
        ContentUnavailableView {
            Label(isRoot ? "Your library is empty" : "This folder is empty", systemImage: "books.vertical")
        } description: {
            Text("Create a notebook to start writing, or a folder to organize your subjects.")
        } actions: {
            Button("New Notebook") { router.sheet = .newNotebook(folder: nil) }.buttonStyle(.borderedProminent)
        }
    }
}
