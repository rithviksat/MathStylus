import Foundation
import SwiftData
import NotebookLogic

@Model
final class Page {
    var id: UUID = UUID()
    var title: String = ""
    var orderIndex: Int = 0
    var createdAt: Date = Date()
    var modifiedAt: Date = Date()
    var isBookmarked: Bool = false

    // Paper appearance. Changing any of these never touches `drawingData`.
    var templateRaw: String = PageTemplateKind.lined.rawValue
    var backgroundHex: String = "#FFFFFF"
    var gridHex: String = "#C9CED8"
    var spacing: Double = 28
    var pageWidth: Double = 612
    var pageHeight: Double = 792
    var marginTop: Double = 36
    var marginLeft: Double = 36
    var marginBottom: Double = 36
    var marginRight: Double = 36

    /// Serialized PKDrawing (Phase 2). Stored externally so large drawings stay out of the main store.
    @Attribute(.externalStorage) var drawingData: Data?

    var notebook: Notebook?

    init(orderIndex: Int, template: PageTemplateKind = .lined) {
        self.id = UUID()
        self.orderIndex = orderIndex
        self.templateRaw = template.rawValue
        self.spacing = template.defaultSpacing
        self.createdAt = Date()
        self.modifiedAt = Date()
    }

    var template: PageTemplateKind {
        get { PageTemplateKind(rawValue: templateRaw) ?? .lined }
        set { templateRaw = newValue.rawValue }
    }

    var margins: Insets {
        get { Insets(top: marginTop, left: marginLeft, bottom: marginBottom, right: marginRight) }
        set { marginTop = newValue.top; marginLeft = newValue.left; marginBottom = newValue.bottom; marginRight = newValue.right }
    }

    func displayTitle(position: Int) -> String {
        title.isEmpty ? "Page \(position)" : title
    }

    /// Copies paper appearance (not content) from another page.
    func copyAppearance(from other: Page) {
        templateRaw = other.templateRaw
        backgroundHex = other.backgroundHex
        gridHex = other.gridHex
        spacing = other.spacing
        pageWidth = other.pageWidth
        pageHeight = other.pageHeight
        margins = other.margins
    }

    func touch() {
        modifiedAt = Date()
        notebook?.touch()
    }
}
