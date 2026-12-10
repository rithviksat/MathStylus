import Foundation

public enum PageTemplateKind: String, CaseIterable, Codable, Sendable, Identifiable {
    case blank, lined, grid, dotted, cornell, graph, mathGrid, worksheet

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .blank: return "Blank"
        case .lined: return "Lined"
        case .grid: return "Grid"
        case .dotted: return "Dotted"
        case .cornell: return "Cornell Notes"
        case .graph: return "Graph Paper"
        case .mathGrid: return "Math Grid"
        case .worksheet: return "Worksheet"
        }
    }

    public var symbolName: String {
        switch self {
        case .blank: return "doc"
        case .lined: return "text.alignleft"
        case .grid: return "squareshape.split.3x3"
        case .dotted: return "circle.grid.3x3"
        case .cornell: return "rectangle.split.2x2"
        case .graph: return "chart.xyaxis.line"
        case .mathGrid: return "function"
        case .worksheet: return "list.number"
        }
    }

    /// Sensible default spacing in page points.
    public var defaultSpacing: Double {
        switch self {
        case .lined, .cornell: return 28
        case .grid, .dotted: return 24
        case .graph, .mathGrid: return 20
        case .worksheet, .blank: return 28
        }
    }
}

public enum PageSizePreset: String, CaseIterable, Codable, Sendable, Identifiable {
    case letter, a4, a5, square

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .letter: return "US Letter"
        case .a4: return "A4"
        case .a5: return "A5"
        case .square: return "Square"
        }
    }

    /// Size in PDF points (1/72 inch).
    public var size: (width: Double, height: Double) {
        switch self {
        case .letter: return (612, 792)
        case .a4: return (595, 842)
        case .a5: return (420, 595)
        case .square: return (700, 700)
        }
    }

    public static func match(width: Double, height: Double) -> PageSizePreset? {
        allCases.first { $0.size.width == width && $0.size.height == height }
    }
}

public struct Insets: Equatable, Codable, Sendable {
    public var top: Double, left: Double, bottom: Double, right: Double
    public init(top: Double, left: Double, bottom: Double, right: Double) {
        self.top = top; self.left = left; self.bottom = bottom; self.right = right
    }
    public static let standard = Insets(top: 36, left: 36, bottom: 36, right: 36)
}

public enum LineWeight: Sendable { case minor, major }

public struct Segment: Equatable, Sendable {
    public var x1: Double, y1: Double, x2: Double, y2: Double
    public var weight: LineWeight
}

public struct Dot: Equatable, Sendable {
    public var x: Double, y: Double
}

public struct TemplateGeometry: Equatable, Sendable {
    public var segments: [Segment] = []
    public var dots: [Dot] = []

    public static let empty = TemplateGeometry()

    /// Pure geometry for a page template in page coordinates (origin top-left).
    /// Shared by on-screen rendering, thumbnails and (later) PDF export.
    public static func make(
        kind: PageTemplateKind,
        width: Double,
        height: Double,
        spacing rawSpacing: Double,
        margins: Insets
    ) -> TemplateGeometry {
        let step = max(rawSpacing, 4)
        let l = margins.left, r = width - margins.right
        let t = margins.top, b = height - margins.bottom
        guard r > l, b > t else { return .empty }
        var g = TemplateGeometry()

        func horizontal(from y0: Double, to y1: Double, x0: Double, x1: Double, majorEvery: Int? = nil) {
            var i = 0
            while true {
                let y = y0 + Double(i) * step
                if y > y1 + 0.001 { break }
                let major = majorEvery.map { i % $0 == 0 } ?? false
                g.segments.append(Segment(x1: x0, y1: y, x2: x1, y2: y, weight: major ? .major : .minor))
                i += 1
            }
        }
        func vertical(from x0: Double, to x1: Double, y0: Double, y1: Double, majorEvery: Int? = nil) {
            var i = 0
            while true {
                let x = x0 + Double(i) * step
                if x > x1 + 0.001 { break }
                let major = majorEvery.map { i % $0 == 0 } ?? false
                g.segments.append(Segment(x1: x, y1: y0, x2: x, y2: y1, weight: major ? .major : .minor))
                i += 1
            }
        }

        switch kind {
        case .blank:
            break
        case .lined:
            horizontal(from: t, to: b, x0: l, x1: r)
        case .grid:
            horizontal(from: t, to: b, x0: l, x1: r)
            vertical(from: l, to: r, y0: t, y1: b)
        case .dotted:
            var row = 0
            while t + Double(row) * step <= b + 0.001 {
                var col = 0
                while l + Double(col) * step <= r + 0.001 {
                    g.dots.append(Dot(x: l + Double(col) * step, y: t + Double(row) * step))
                    col += 1
                }
                row += 1
            }
        case .graph:
            horizontal(from: t, to: b, x0: l, x1: r, majorEvery: 5)
            vertical(from: l, to: r, y0: t, y1: b, majorEvery: 5)
        case .mathGrid:
            horizontal(from: t, to: b, x0: l, x1: r, majorEvery: 5)
            vertical(from: l, to: r, y0: t, y1: b, majorEvery: 5)
            let cx = l + (((r - l) / 2) / step).rounded(.down) * step
            let cy = t + (((b - t) / 2) / step).rounded(.down) * step
            g.segments.append(Segment(x1: l, y1: cy, x2: r, y2: cy, weight: .major))
            g.segments.append(Segment(x1: cx, y1: t, x2: cx, y2: b, weight: .major))
        case .cornell:
            let cueX = l + (r - l) * 0.28
            let headerY = t + (b - t) * 0.12
            let summaryY = t + (b - t) * 0.82
            g.segments.append(Segment(x1: l, y1: headerY, x2: r, y2: headerY, weight: .major))
            g.segments.append(Segment(x1: cueX, y1: headerY, x2: cueX, y2: summaryY, weight: .major))
            g.segments.append(Segment(x1: l, y1: summaryY, x2: r, y2: summaryY, weight: .major))
            horizontal(from: headerY + step, to: summaryY - step * 0.5, x0: cueX, x1: r)
        case .worksheet:
            let headerY = t + 40
            guard headerY < b else { break }
            g.segments.append(Segment(x1: l, y1: headerY, x2: r, y2: headerY, weight: .major))
            g.segments.append(Segment(x1: l + 28, y1: headerY, x2: l + 28, y2: b, weight: .major))
            let blocks = 5
            let blockHeight = (b - headerY) / Double(blocks)
            for i in 1..<blocks {
                let y = headerY + blockHeight * Double(i)
                g.segments.append(Segment(x1: l, y1: y, x2: r, y2: y, weight: .minor))
            }
        }
        return g
    }
}
