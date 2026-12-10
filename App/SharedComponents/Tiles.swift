import SwiftUI

struct NotebookCoverView: View {
    let title: String
    let colorHex: String
    let imageData: Data?
    var isPinned: Bool = false

    var body: some View {
        let base = Color(hex: colorHex)
        ZStack(alignment: .bottomLeading) {
            if let imageData, let image = UIImage(data: imageData) {
                Color.black.opacity(0.1)
                    .overlay(Image(uiImage: image).resizable().scaledToFill())
                LinearGradient(colors: [.clear, .black.opacity(0.5)], startPoint: .init(x: 0.5, y: 0.45), endPoint: .bottom)
            } else {
                base
                LinearGradient(colors: [.white.opacity(0.10), .clear], startPoint: .top, endPoint: .center)
                Image(systemName: "function")
                    .font(.system(size: 54, weight: .ultraLight))
                    .foregroundStyle(.white.opacity(0.16))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .padding(16)
            }
            Text(title)
                .font(.system(.headline, design: .serif).weight(.semibold))
                .foregroundStyle(.white)
                .shadow(color: .black.opacity(0.25), radius: 2, y: 1)
                .lineLimit(3)
                .multilineTextAlignment(.leading)
                .padding(.leading, 20).padding(.trailing, 12).padding(.bottom, 14)
            // Spine
            HStack(spacing: 0) {
                Rectangle().fill(.black.opacity(0.16)).frame(width: 8)
                Rectangle().fill(.white.opacity(0.14)).frame(width: 0.8)
                Spacer()
            }
            if isPinned {
                Image(systemName: "bookmark.fill")
                    .font(.system(size: 22))
                    .foregroundStyle(.white.opacity(0.95))
                    .shadow(radius: 2)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .padding(.trailing, 14)
                    .offset(y: -3)
            }
        }
        .aspectRatio(3.0 / 4.0, contentMode: .fit)
        .clipShape(UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 6, bottomTrailingRadius: 14, topTrailingRadius: 14, style: .continuous))
        .shadow(color: .black.opacity(0.22), radius: 10, x: 2, y: 6)
    }
}

struct NotebookTile: View {
    let notebook: Notebook
    @Environment(AppRouter.self) private var router
    @Environment(\.modelContext) private var context

    var body: some View {
        Button {
            router.openNotebook = notebook
        } label: {
            VStack(alignment: .leading, spacing: 10) {
                NotebookCoverView(title: notebook.title, colorHex: notebook.coverColorHex, imageData: notebook.coverImageData, isPinned: notebook.isPinned)
                VStack(alignment: .leading, spacing: 2) {
                    Text(notebook.title).font(.cardTitle).lineLimit(1)
                    Text("\(notebook.pages.count) page\(notebook.pages.count == 1 ? "" : "s") · \(notebook.modifiedAt.formatted(.relative(presentation: .named)))")
                        .font(.cardCaption).foregroundStyle(.secondary).lineLimit(1)
                }
                .padding(.horizontal, 2)
            }
        }
        .buttonStyle(PressableStyle())
        .contextMenu {
            Button { router.openNotebook = notebook } label: { Label("Open", systemImage: "book") }
            Button {
                notebook.isPinned.toggle()
                LibraryService.save(context)
            } label: { Label(notebook.isPinned ? "Unpin" : "Pin", systemImage: notebook.isPinned ? "pin.slash" : "pin") }
            Button { router.sheet = .editNotebook(notebook) } label: { Label("Rename & Customize", systemImage: "paintbrush") }
            Button { _ = LibraryService.duplicate(notebook: notebook, in: context) } label: { Label("Duplicate", systemImage: "plus.square.on.square") }
            Button { router.sheet = .moveNotebook(notebook) } label: { Label("Move…", systemImage: "folder") }
            Divider()
            Button(role: .destructive) { router.deletion = .notebook(notebook) } label: { Label("Delete", systemImage: "trash") }
        }
    }
}

struct FolderTile: View {
    let folder: Folder
    @Environment(AppRouter.self) private var router
    @Environment(\.modelContext) private var context

    var body: some View {
        let tint = Color(hex: folder.colorHex)
        NavigationLink(value: folder) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top) {
                    Image(systemName: folder.iconName)
                        .font(.system(size: 20, weight: .medium))
                        .foregroundStyle(tint)
                        .frame(width: 42, height: 42)
                        .background(tint.opacity(0.14), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    Spacer()
                    if folder.isPinned {
                        Image(systemName: "pin.fill").font(.caption).foregroundStyle(.secondary)
                    }
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(folder.name).font(.cardTitle).lineLimit(1).foregroundStyle(.primary)
                    Text(summary).font(.cardCaption).foregroundStyle(.secondary).lineLimit(1)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .cardStyle(corner: 18)
        }
        .buttonStyle(PressableStyle())
        .contextMenu {
            Button {
                folder.isPinned.toggle()
                LibraryService.save(context)
            } label: { Label(folder.isPinned ? "Unpin" : "Pin", systemImage: folder.isPinned ? "pin.slash" : "pin") }
            Button { router.sheet = .editFolder(folder) } label: { Label("Rename & Customize", systemImage: "paintbrush") }
            Button { router.sheet = .newNotebook(folder: folder) } label: { Label("New Notebook Here", systemImage: "square.and.pencil") }
            Button { router.sheet = .newFolder(parent: folder) } label: { Label("New Subfolder", systemImage: "folder.badge.plus") }
            Button { router.sheet = .moveFolder(folder) } label: { Label("Move…", systemImage: "folder") }
            Divider()
            Button(role: .destructive) { router.deletion = .folder(folder) } label: { Label("Delete", systemImage: "trash") }
        }
    }

    private var summary: String {
        let n = folder.notebooks.count, f = folder.subfolders.count
        var parts = ["\(n) notebook\(n == 1 ? "" : "s")"]
        if f > 0 { parts.append("\(f) folder\(f == 1 ? "" : "s")") }
        return parts.joined(separator: " · ")
    }
}
