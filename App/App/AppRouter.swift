import SwiftUI
import Observation

/// Pending dialogs/sheets for library items, raised from anywhere via the environment.
enum LibrarySheet: Identifiable {
    case newFolder(parent: Folder?)
    case editFolder(Folder)
    case newNotebook(folder: Folder?)
    case editNotebook(Notebook)
    case moveFolder(Folder)
    case moveNotebook(Notebook)

    var id: String {
        switch self {
        case .newFolder(let p): return "newFolder-\(p?.id.uuidString ?? "root")"
        case .editFolder(let f): return "editFolder-\(f.id)"
        case .newNotebook(let f): return "newNotebook-\(f?.id.uuidString ?? "root")"
        case .editNotebook(let n): return "editNotebook-\(n.id)"
        case .moveFolder(let f): return "moveFolder-\(f.id)"
        case .moveNotebook(let n): return "moveNotebook-\(n.id)"
        }
    }
}

enum LibraryDeletion: Identifiable {
    case folder(Folder)
    case notebook(Notebook)

    var id: String {
        switch self {
        case .folder(let f): return "folder-\(f.id)"
        case .notebook(let n): return "notebook-\(n.id)"
        }
    }

    var title: String {
        switch self {
        case .folder(let f): return "Delete “\(f.name)”?"
        case .notebook(let n): return "Delete “\(n.title)”?"
        }
    }

    var message: String {
        switch self {
        case .folder(let f):
            let count = f.recursiveNotebookCount
            return count == 0 ? "This folder is empty." : "This also permanently deletes \(count) notebook\(count == 1 ? "" : "s") inside it. This cannot be undone."
        case .notebook(let n):
            return "This permanently deletes the notebook and its \(n.pages.count) page\(n.pages.count == 1 ? "" : "s"). This cannot be undone."
        }
    }
}

@Observable
final class AppRouter {
    var openNotebook: Notebook?
    var sheet: LibrarySheet?
    var deletion: LibraryDeletion?
}
