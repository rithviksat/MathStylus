import SwiftUI
import SwiftData
import NotebookLogic

struct HomeView: View {
    @Query private var folders: [Folder]
    @Query private var notebooks: [Notebook]
    @Query private var pages: [Page]
    @Environment(AppRouter.self) private var router
    @State private var searchText = ""

    private var pinnedFolders: [Folder] { folders.filter(\.isPinned).sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending } }
    private var pinnedNotebooks: [Notebook] { notebooks.filter(\.isPinned).sorted { $0.modifiedAt > $1.modifiedAt } }
    private var recentlyOpened: [Notebook] {
        notebooks.compactMap { nb in nb.lastOpenedAt.map { (nb, $0) } }.sorted { $0.1 > $1.1 }.prefix(10).map { $0.0 }
    }
    private var recentlyEdited: [Notebook] {
        notebooks.sorted { $0.modifiedAt > $1.modifiedAt }.prefix(10).map { $0 }
    }

    private var greeting: String {
        switch Calendar.current.component(.hour, from: Date()) {
        case 5..<12: return "Good morning"
        case 12..<18: return "Good afternoon"
        default: return "Good evening"
        }
    }

    var body: some View {
        Group {
            if !searchText.trimmingCharacters(in: .whitespaces).isEmpty {
                SearchResultsView(query: searchText, folders: folders, notebooks: notebooks, pages: pages)
            } else if folders.isEmpty && notebooks.isEmpty {
                ScrollView { EmptyLibraryView(isRoot: true).padding(.top, 60) }
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 34) {
                        header
                        if let last = recentlyOpened.first { ContinueCard(notebook: last) }
                        if !pinnedFolders.isEmpty || !pinnedNotebooks.isEmpty {
                            VStack(alignment: .leading, spacing: 14) {
                                SectionHeader(title: "Pinned")
                                LazyVGrid(columns: tileColumns, spacing: 22) {
                                    ForEach(pinnedFolders) { FolderTile(folder: $0) }
                                    ForEach(pinnedNotebooks) { NotebookTile(notebook: $0) }
                                }
                            }
                        }
                        shelf("Recently Opened", recentlyOpened.dropFirst().map { $0 })
                        shelf("Recently Edited", recentlyEdited)
                    }
                    .padding(.horizontal, 28).padding(.vertical, 20)
                    .frame(maxWidth: 1100)
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .screenBackground()
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $searchText, prompt: "Search folders, notebooks and pages")
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button { router.sheet = .newFolder(parent: nil) } label: { Label("New Folder", systemImage: "folder.badge.plus") }
                Button { router.sheet = .newNotebook(folder: nil) } label: { Label("New Notebook", systemImage: "square.and.pencil") }
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(greeting).font(.system(size: 34, weight: .bold))
            Text("\(notebooks.count) notebook\(notebooks.count == 1 ? "" : "s") · \(pages.count) page\(pages.count == 1 ? "" : "s")")
                .font(.subheadline).foregroundStyle(.secondary)
        }
    }

    @ViewBuilder private func shelf(_ title: String, _ items: [Notebook]) -> some View {
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                SectionHeader(title: title)
                ScrollView(.horizontal, showsIndicators: false) {
                    LazyHStack(alignment: .top, spacing: 22) {
                        ForEach(items) { NotebookTile(notebook: $0).frame(width: 170) }
                    }
                    .padding(.vertical, 8).padding(.horizontal, 2)
                }
                .scrollClipDisabled()
            }
        }
    }
}

private struct ContinueCard: View {
    let notebook: Notebook
    @Environment(AppRouter.self) private var router

    var body: some View {
        Button { router.openNotebook = notebook } label: {
            HStack(spacing: 22) {
                NotebookCoverView(title: notebook.title, colorHex: notebook.coverColorHex, imageData: notebook.coverImageData)
                    .frame(width: 96)
                VStack(alignment: .leading, spacing: 6) {
                    Text("CONTINUE WRITING").font(.caption2.weight(.semibold)).tracking(1.2).foregroundStyle(.secondary)
                    Text(notebook.title).font(.title2.weight(.semibold)).lineLimit(2)
                    Text("\(notebook.pages.count) page\(notebook.pages.count == 1 ? "" : "s") · edited \(notebook.modifiedAt.formatted(.relative(presentation: .named)))")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: "arrow.right")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(Color.accentColor, in: Circle())
            }
            .padding(18)
            .cardStyle(corner: 22)
        }
        .buttonStyle(PressableStyle())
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
        let bookmarked = pages.filter { $0.isBookmarked && $0.notebook != nil }
        ScrollView {
            if favFolders.isEmpty && favNotebooks.isEmpty && bookmarked.isEmpty {
                EmptyStateView(symbol: "star", title: "No favorites yet",
                               message: "Touch and hold a notebook or folder to pin it, or bookmark a page while writing. They’ll appear here.")
                    .padding(.top, 60)
            } else {
                VStack(alignment: .leading, spacing: 30) {
                    if !favFolders.isEmpty || !favNotebooks.isEmpty {
                        SectionHeader(title: "Pinned")
                        LazyVGrid(columns: tileColumns, spacing: 22) {
                            ForEach(favFolders) { FolderTile(folder: $0) }
                            ForEach(favNotebooks) { NotebookTile(notebook: $0) }
                        }
                    }
                    if !bookmarked.isEmpty {
                        SectionHeader(title: "Bookmarked Pages")
                        VStack(spacing: 0) {
                            ForEach(bookmarked) { page in
                                if let nb = page.notebook {
                                    Button { router.openNotebook = nb } label: {
                                        HStack(spacing: 12) {
                                            Image(systemName: "bookmark.fill").foregroundStyle(.tint)
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(page.displayTitle(position: page.orderIndex + 1)).font(.cardTitle)
                                                Text(nb.title).font(.cardCaption).foregroundStyle(.secondary)
                                            }
                                            Spacer()
                                            Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
                                        }
                                        .padding(14)
                                        .contentShape(Rectangle())
                                    }
                                    .buttonStyle(.plain)
                                    if page.id != bookmarked.last?.id { Divider().padding(.leading, 40) }
                                }
                            }
                        }
                        .cardStyle(corner: 16)
                    }
                }
                .padding(28)
                .frame(maxWidth: 1100).frame(maxWidth: .infinity)
            }
        }
        .screenBackground()
        .navigationTitle("Favorites")
    }
}

struct RecentsView: View {
    @Query private var notebooks: [Notebook]

    var body: some View {
        let opened = notebooks.compactMap { nb in nb.lastOpenedAt.map { (nb, $0) } }.sorted { $0.1 > $1.1 }.map { $0.0 }
        let edited = notebooks.sorted { $0.modifiedAt > $1.modifiedAt }
        ScrollView {
            if opened.isEmpty && edited.isEmpty {
                EmptyStateView(symbol: "clock", title: "Nothing recent", message: "Notebooks you open or edit show up here.").padding(.top, 60)
            } else {
                VStack(alignment: .leading, spacing: 30) {
                    if !opened.isEmpty {
                        SectionHeader(title: "Recently Opened")
                        LazyVGrid(columns: tileColumns, spacing: 22) { ForEach(opened) { NotebookTile(notebook: $0) } }
                    }
                    SectionHeader(title: "Recently Edited")
                    LazyVGrid(columns: tileColumns, spacing: 22) { ForEach(edited) { NotebookTile(notebook: $0) } }
                }
                .padding(28)
                .frame(maxWidth: 1100).frame(maxWidth: .infinity)
            }
        }
        .screenBackground()
        .navigationTitle("Recents")
    }
}
