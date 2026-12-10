import Foundation
import SwiftData

@Model
final class Folder {
    var id: UUID = UUID()
    var name: String = "Untitled Folder"
    var iconName: String = "folder.fill"
    var colorHex: String = "#4F7CFF"
    var isPinned: Bool = false
    var createdAt: Date = Date()
    var modifiedAt: Date = Date()

    var parent: Folder?

    @Relationship(deleteRule: .cascade, inverse: \Folder.parent)
    var subfolders: [Folder] = []

    @Relationship(deleteRule: .cascade, inverse: \Notebook.folder)
    var notebooks: [Notebook] = []

    init(name: String, parent: Folder? = nil, iconName: String = "folder.fill", colorHex: String = "#4F7CFF") {
        self.id = UUID()
        self.name = name
        self.iconName = iconName
        self.colorHex = colorHex
        self.createdAt = Date()
        self.modifiedAt = Date()
        self.parent = parent
    }

    /// Total notebooks in this folder and all subfolders.
    var recursiveNotebookCount: Int {
        notebooks.count + subfolders.reduce(0) { $0 + $1.recursiveNotebookCount }
    }
}
