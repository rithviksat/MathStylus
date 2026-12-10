import Foundation
import SwiftData
import NotebookLogic

@Model
final class Notebook {
    var id: UUID = UUID()
    var title: String = "Untitled Notebook"
    var coverColorHex: String = "#3B5BDB"
    @Attribute(.externalStorage) var coverImageData: Data?
    var isPinned: Bool = false
    var createdAt: Date = Date()
    var modifiedAt: Date = Date()
    var lastOpenedAt: Date?

    var folder: Folder?

    @Relationship(deleteRule: .cascade, inverse: \Page.notebook)
    var pages: [Page] = []

    init(title: String, coverColorHex: String = "#3B5BDB", folder: Folder? = nil) {
        self.id = UUID()
        self.title = title
        self.coverColorHex = coverColorHex
        self.folder = folder
        self.createdAt = Date()
        self.modifiedAt = Date()
    }

    var sortedPages: [Page] {
        pages.sorted { $0.orderIndex < $1.orderIndex }
    }

    /// Rewrites `orderIndex` so it matches the given order exactly (0...n-1).
    func applyOrder(_ ordered: [Page]) {
        for (index, page) in ordered.enumerated() where page.orderIndex != index {
            page.orderIndex = index
        }
    }

    func touch() { modifiedAt = Date() }
}
