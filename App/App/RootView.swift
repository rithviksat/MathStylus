import SwiftUI
import SwiftData

enum SidebarItem: Hashable {
    case home, library, favorites, recents, settings
    case folder(UUID)

    var title: String {
        switch self {
        case .home: return "Home"
        case .library: return "Library"
        case .favorites: return "Favorites"
        case .recents: return "Recents"
        case .settings: return "Settings"
        case .folder: return "Folder"
        }
    }
    var symbol: String {
        switch self {
        case .home: return "house"
        case .library: return "books.vertical"
        case .favorites: return "star"
        case .recents: return "clock"
        case .settings: return "gearshape"
        case .folder: return "folder"
        }
    }
}

struct RootView: View {
    @Environment(\.modelContext) private var context
    @Query(filter: #Predicate<Folder> { $0.isPinned }, sort: \Folder.name) private var pinnedFolders: [Folder]
    @State private var router = AppRouter()
    @State private var selection: SidebarItem? = .home

    var body: some View {
        NavigationSplitView {
            List(selection: $selection) {
                Section {
                    ForEach([SidebarItem.home, .library, .favorites, .recents], id: \.self) { item in
                        Label(item.title, systemImage: item.symbol).tag(item)
                    }
                }
                if !pinnedFolders.isEmpty {
                    Section("Pinned Folders") {
                        ForEach(pinnedFolders) { folder in
                            Label {
                                Text(folder.name)
                            } icon: {
                                Image(systemName: folder.iconName).foregroundStyle(Color(hex: folder.colorHex))
                            }
                            .tag(SidebarItem.folder(folder.id))
                        }
                    }
                }
                Section {
                    Label(SidebarItem.settings.title, systemImage: SidebarItem.settings.symbol).tag(SidebarItem.settings)
                }
            }
            .listStyle(.sidebar)
            .navigationTitle("MathStylus")
            .safeAreaInset(edge: .bottom) {
                Button { router.sheet = .newNotebook(folder: nil) } label: {
                    Label("New Notebook", systemImage: "plus")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(PillButtonStyle(prominent: true))
                .padding(.horizontal, 16).padding(.bottom, 12)
            }
        } detail: {
            NavigationStack {
                detailContent
                    .navigationDestination(for: Folder.self) { LibraryView(folder: $0) }
            }
            .id(selection)
        }
        .environment(router)
        .fullScreenCover(item: $router.openNotebook) { notebook in
            NotebookView(notebook: notebook)
        }
        .sheet(item: $router.sheet) { sheet in
            sheetContent(sheet)
        }
        .alert(
            router.deletion?.title ?? "",
            isPresented: Binding(get: { router.deletion != nil }, set: { if !$0 { router.deletion = nil } }),
            presenting: router.deletion
        ) { deletion in
            Button("Delete", role: .destructive) { perform(deletion) }
            Button("Cancel", role: .cancel) {}
        } message: { deletion in
            Text(deletion.message)
        }
    }

    @ViewBuilder private var detailContent: some View {
        switch selection ?? .home {
        case .home: HomeView()
        case .library: LibraryView(folder: nil)
        case .favorites: FavoritesView()
        case .recents: RecentsView()
        case .settings: SettingsView()
        case .folder(let id):
            if let folder = pinnedFolders.first(where: { $0.id == id }) { LibraryView(folder: folder) } else { HomeView() }
        }
    }

    @ViewBuilder private func sheetContent(_ sheet: LibrarySheet) -> some View {
        switch sheet {
        case .newFolder(let parent): FolderEditorSheet(mode: .create(parent: parent))
        case .editFolder(let folder): FolderEditorSheet(mode: .edit(folder))
        case .newNotebook(let folder): NotebookEditorSheet(mode: .create(folder: folder))
        case .editNotebook(let notebook): NotebookEditorSheet(mode: .edit(notebook))
        case .moveFolder(let folder): MoveDestinationSheet(target: .folder(folder))
        case .moveNotebook(let notebook): MoveDestinationSheet(target: .notebook(notebook))
        }
    }

    private func perform(_ deletion: LibraryDeletion) {
        switch deletion {
        case .folder(let folder): LibraryService.delete(folder: folder, in: context)
        case .notebook(let notebook): LibraryService.delete(notebook: notebook, in: context)
        }
    }
}
