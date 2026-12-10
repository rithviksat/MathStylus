import Foundation
import NotebookLogic

/// A reusable custom page template (paper look + size + margins). Stored locally in UserDefaults.
struct PagePreset: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    var template: PageTemplateKind
    var backgroundHex: String
    var gridHex: String
    var spacing: Double
    var pageWidth: Double
    var pageHeight: Double
    var margins: Insets

    init(name: String, from page: Page) {
        self.name = name
        self.template = page.template
        self.backgroundHex = page.backgroundHex
        self.gridHex = page.gridHex
        self.spacing = page.spacing
        self.pageWidth = page.pageWidth
        self.pageHeight = page.pageHeight
        self.margins = page.margins
    }

    func apply(to page: Page) {
        page.template = template
        page.backgroundHex = backgroundHex
        page.gridHex = gridHex
        page.spacing = spacing
        page.pageWidth = pageWidth
        page.pageHeight = pageHeight
        page.margins = margins
        page.touch()
    }
}

enum PresetStore {
    private static let key = "pref.pagePresets"

    static func load() -> [PagePreset] {
        guard let data = UserDefaults.standard.data(forKey: key),
              let presets = try? JSONDecoder().decode([PagePreset].self, from: data) else { return [] }
        return presets
    }

    static func save(_ presets: [PagePreset]) {
        if let data = try? JSONEncoder().encode(presets) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }
}
