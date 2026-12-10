import SwiftUI

struct NotebookCoverView: View {
    let title: String
    let colorHex: String
    let imageData: Data?

    var body: some View {
        let base = Color(hex: colorHex)
        ZStack(alignment: .bottomLeading) {
            if let imageData, let image = UIImage(data: imageData) {
                Image(uiImage: image).resizable().scaledToFill()
                LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)
            } else {
                base
            }
            Text(title)
                .font(.system(.headline, design: .serif).weight(.semibold))
                .foregroundStyle(.white)
                .lineLimit(3)
                .multilineTextAlignment(.leading)
                .padding(12)
                .padding(.leading, 8)
            // Spine
            HStack {
                Rectangle().fill(.black.opacity(0.18)).frame(width: 9)
                Spacer()
            }
        }
        .aspectRatio(3.0 / 4.0, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .shadow(color: .black.opacity(0.18), radius: 8, y: 4)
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
            VStack(alignment: .leading, spacing: 8) {
                NotebookCoverView(title: notebook.title, colorHex: notebook.coverColorHex, imageData: notebook.coverImageData)
                    .overlay(alignment: .topTrailing) {
                        if notebook.isPinned {
                            Image(systemName: "pin.fill").font(.caption).foregroundStyle(.white).padding(8)
                        }
                    }
                VStack(alignment: .leading, spacing: 2) {
                    Text(notebook.title).font(.subheadline.weight(.medium)).lineLimit(1)
                    Text("\(notebook.pages.count) page\(notebook.pages.count == 1 ? "" : "s") · \(notebook.modifiedAt.formatted(.relative(presentation: .named)))")
                        .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
            }
        }
        .buttonStyle(.plain)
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
        NavigationLink(value: folder) {
            VStack(spacing: 10) {
                ZStack {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .fill(Color(hex: folder.colorHex).opacity(0.14))
                    Image(systemName: folder.iconName)
                        .font(.system(size: 40, weight: .regular))
                        .foregroundStyle(Color(hex: folder.colorHex))
                    if folder.isPinned {
                        Image(systemName: "pin.fill").font(.caption).foregroundStyle(Color(hex: folder.colorHex))
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing).padding(10)
                    }
                }
                .aspectRatio(4.0 / 3.0, contentMode: .fit)
                VStack(spacing: 2) {
                    Text(folder.name).font(.subheadline.weight(.medium)).lineLimit(1)
                    Text("\(folder.notebooks.count) notebook\(folder.notebooks.count == 1 ? "" : "s")\(folder.subfolders.isEmpty ? "" : " · \(folder.subfolders.count) folder\(folder.subfolders.count == 1 ? "" : "s")")")
                        .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
            }
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button {
                folder.isPinned.toggle()
                LibraryService.save(context)
            } label: { Label(folder.isPinned ? "Unpin" : "Pin", systemImage: folder.isPinned ? "pin.slash" : "pin") }
            Button { router.sheet = .editFolder(folder) } label: { Label("Rename & Customize", systemImage: "paintbrush") }
            Button { router.sheet = .newFolder(parent: folder) } label: { Label("New Subfolder", systemImage: "folder.badge.plus") }
            Button { router.sheet = .moveFolder(folder) } label: { Label("Move…", systemImage: "folder") }
            Divider()
            Button(role: .destructive) { router.deletion = .folder(folder) } label: { Label("Delete", systemImage: "trash") }
        }
    }
}

struct SectionHeader: View {
    let title: String
    var body: some View {
        Text(title).font(.title3.weight(.semibold)).frame(maxWidth: .infinity, alignment: .leading)
    }
}

let tileColumns = [GridItem(.adaptive(minimum: 160, maximum: 220), spacing: 20, alignment: .top)]
