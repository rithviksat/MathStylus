import SwiftUI
import SwiftData
import NotebookLogic

struct HomeView: View {
    @Query private var folders: [Folder]
    @Query private var notebooks: [Notebook]
    @Query private var pages: [Page]
    @Environment(AppRouter.self) private var router
    @State private var searchText = ""

    private var pinnedFolders: [Folder] { folders.filter(\.isPinned).sorted { $0.name < $1.name } }
    private var pinnedNotebooks: [Notebook] { notebooks.filter(\.isPinned).sorted { $0.modifiedAt > $1.modifiedAt } }
    private var recentlyOpened: [Notebook] {
        notebooks.filter { $0.lastOpenedAt != nil }.sorted { $0.lastOpenedAt! > $1.lastOpenedAt! }.prefix(8).map { $0 }
    }
    private var recentlyEdited: [Notebook] {
        notebooks.sorted { $0.modifiedAt > $1.modifiedAt }.prefix(8).map { $0 }
    }

    var body: some View {
        Group {
            if !searchText.trimmingCharacters(in: .whitespaces).isEmpty {
                SearchResultsView(query: searchText, folders: folders, notebooks: notebooks, pages: pages)
            } else if folders.isEmpty && notebooks.isEmpty {
                EmptyLibraryView(isRoot: true)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 28) {
                        if !pinnedFolders.isEmpty || !pinnedNotebooks.isEmpty {
                            SectionHeader(title: "Pinned")
                            LazyVGrid(columns: tileColumns, spacing: 24) {
                                ForEach(pinnedFolders) { FolderTile(folder: $0) }
                                ForEach(pinnedNotebooks) { NotebookTile(notebook: $0) }
                            }
                        }
                        if !recentlyOpened.isEmpty {
                            SectionHeader(title: "Recently Opened")
                            LazyVGrid(columns: tileColumns, spacing: 24) {
                                ForEach(recentlyOpened) { NotebookTile(notebook: $0) }
                            }
                        }
                        SectionHeader(title: "Recently Edited")
                        LazyVGrid(columns: tileColumns, spacing: 24) {
                            ForEach(recentlyEdited) { NotebookTile(notebook: $0) }
                        }
                    }
                    .padding(24)
                }
            }
        }
        .navigationTitle("Home")
        .searchable(text: $searchText, prompt: "Search folders, notebooks and pages")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { router.sheet = .newFolder(parent: nil) } label: { Label("New Folder", systemImage: "folder.badge.plus") }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button { router.sheet = .newNotebook(folder: nil) } label: { Label("New Notebook", systemImage: "square.and.pencil") }
            }
        }
    }
}

struct FavoritesView: View {
    @Query private var folders: [Folder]
    @Query private var notebooks: [Notebook]
    @Query private var pages: [Page]
    @Environment(AppRouter.self) private var router

    var body: some View {
        let favFolders = folders.filter(\.isPinned)
        let favNotebooks = notebooks.filter(\.isPinned)
        let bookmarked = pages.filter(\.isBookmarked)
        ScrollView {
            if favFolders.isEmpty && favNotebooks.isEmpty && bookmarked.isEmpty {
                ContentUnavailableView("No favorites yet", systemImage: "star", description: Text("Pin a notebook or folder (touch and hold it), or bookmark a page, and it appears here."))
                    .padding(.top, 80)
            } else {
                VStack(alignment: .leading, spacing: 28) {
                    if !favFolders.isEmpty || !favNotebooks.isEmpty {
                        SectionHeader(title: "Pinned")
                        LazyVGrid(columns: tileColumns, spacing: 24) {
                            ForEach(favFolders) { FolderTile(folder: $0) }
                            ForEach(favNotebooks) { NotebookTile(notebook: $0) }
                        }
                    }
                    if !bookmarked.isEmpty {
                        SectionHeader(title: "Bookmarked Pages")
                        ForEach(bookmarked) { page in
                            if let nb = page.notebook {
                                Button { router.openNotebook = nb } label: {
                                    Label("\(nb.title) — \(page.displayTitle(position: page.orderIndex + 1))", systemImage: "bookmark.fill")
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                }.buttonStyle(.bordered)
                            }
                        }
                    }
                }
                .padding(24)
            }
        }
        .navigationTitle("Favorites")
    }
}

struct RecentsView: View {
    @Query private var notebooks: [Notebook]

    var body: some View {
        let opened = notebooks.filter { $0.lastOpenedAt != nil }.sorted { $0.lastOpenedAt! > $1.lastOpenedAt! }
        let edited = notebooks.sorted { $0.modifiedAt > $1.modifiedAt }
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                if !opened.isEmpty {
                    SectionHeader(title: "Recently Opened")
                    LazyVGrid(columns: tileColumns, spacing: 24) { ForEach(opened) { NotebookTile(notebook: $0) } }
                }
                if !edited.isEmpty {
                    SectionHeader(title: "Recently Edited")
                    LazyVGrid(columns: tileColumns, spacing: 24) { ForEach(edited) { NotebookTile(notebook: $0) } }
                }
                if opened.isEmpty && edited.isEmpty {
                    ContentUnavailableView("Nothing recent", systemImage: "clock", description: Text("Notebooks you open or edit show up here."))
                        .padding(.top, 80)
                }
            }
            .padding(24)
        }
        .navigationTitle("Recents")
    }
}
