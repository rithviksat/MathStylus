import SwiftUI
import UIKit
import os
import NotebookLogic

enum AppLog {
    private static let logger = Logger(subsystem: "com.personal.mathstylus", category: "app")
    static func info(_ message: String) { logger.info("\(message, privacy: .public)") }
    static func error(_ message: String) { logger.error("\(message, privacy: .public)") }
}

extension Color {
    init(hex: String) {
        if let c = HexColor.parse(hex) {
            self.init(.sRGB, red: c.r, green: c.g, blue: c.b, opacity: 1)
        } else {
            self.init(.sRGB, red: 0.5, green: 0.5, blue: 0.5, opacity: 1)
        }
    }

    var hexString: String {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        UIColor(self).getRed(&r, green: &g, blue: &b, alpha: &a)
        return HexColor.format(r: Double(r), g: Double(g), b: Double(b))
    }
}

enum Theme {
    static let corner: CGFloat = 16
    static let smallCorner: CGFloat = 10
    static let spacing: CGFloat = 16

    /// Curated palette used for covers, folders and accents.
    static let palette: [String] = [
        "#3B5BDB", "#4F7CFF", "#0CA678", "#2F9E44", "#F08C00", "#E8590C",
        "#E03131", "#C2255C", "#9C36B5", "#6741D9", "#495057", "#1C1C1E"
    ]

    static let folderIcons: [String] = [
        "folder.fill", "book.closed.fill", "function", "x.squareroot", "atom",
        "graduationcap.fill", "pencil.and.ruler.fill", "chart.bar.fill",
        "flask.fill", "globe.europe.africa.fill", "star.fill", "heart.fill"
    ]
}

enum AppearanceMode: String, CaseIterable, Identifiable {
    case system, light, dark
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
    var colorScheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }
}

enum PrefKey {
    static let appearance = "pref.appearance"
    static let accentHex = "pref.accentHex"
    static let sortOption = "pref.sortOption"
    static let defaultTemplate = "pref.defaultTemplate"
    static let fingerDrawing = "pref.fingerDrawing"
}
