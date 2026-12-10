import SwiftUI
import SwiftData
import NotebookLogic

struct MoveDestinationSheet: View {
    enum Target {
        case folder(Folder)
        case notebook(Notebook)
    }
    let target: Target

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query private var allFolders: [Folder]
    @State private var failed = false

    private var movingFolderID: UUID? { if case .folder(let f) = target { return f.id } else { return nil } }

    /// Depth-first flattened tree with indentation level.
    private struct Entry: Identifiable {
        let folder: Folder
        let level: Int
        var id: UUID { folder.id }
    }

    private func flattened(parent: Folder?, level: Int) -> [Entry] {
        let children = allFolders.filter { $0.parent?.id == parent?.id }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
        return children.flatMap { [Entry(folder: $0, level: level)] + flattened(parent: $0, level: level + 1) }
    }

    private func isAllowed(_ destination: Folder?) -> Bool {
        guard let movingFolderID else { return true }
        return FolderRules.canMove(folder: movingFolderID, to: destination?.id) { id in
            allFolders.first { $0.id == id }?.parent?.id
        }
    }

    var body: some View {
        NavigationStack {
            List {
                row(title: "Library (top level)", icon: "books.vertical", level: 0, destination: nil)
                ForEach(flattened(parent: nil, level: 1)) { entry in
                    row(title: entry.folder.name, icon: entry.folder.iconName, level: entry.level, destination: entry.folder)
                }
            }
            .navigationTitle("Move To")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .alert("Can’t move there", isPresented: $failed) { Button("OK", role: .cancel) {} } message: {
                Text("A folder can’t be moved into itself or one of its own subfolders.")
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func row(title: String, icon: String, level: Int, destination: Folder?) -> some View {
        let allowed = isAllowed(destination)
        return Button {
            apply(destination)
        } label: {
            Label(title, systemImage: icon).padding(.leading, CGFloat(level) * 18)
        }
        .disabled(!allowed)
    }

    private func apply(_ destination: Folder?) {
        switch target {
        case .folder(let folder):
            if LibraryService.move(folder: folder, to: destination, in: context) { dismiss() } else { failed = true }
        case .notebook(let notebook):
            LibraryService.move(notebook: notebook, to: destination, in: context)
            dismiss()
        }
    }
}
