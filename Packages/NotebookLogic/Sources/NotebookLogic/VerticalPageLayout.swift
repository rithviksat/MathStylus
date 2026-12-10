import Foundation

public struct PageDescriptor: Equatable, Sendable {
    public let id: UUID
    public let width: Double
    public let height: Double
    public init(id: UUID, width: Double, height: Double) {
        self.id = id; self.width = width; self.height = height
    }
}

public struct PageFrame: Equatable, Sendable {
    public let id: UUID
    public let x: Double
    public let y: Double
    public let width: Double
    public let height: Double
    /// displayed size / page units. Drawing coordinates stay in page units regardless of this.
    public let scale: Double
    public var maxY: Double { y + height }

    public init(id: UUID, x: Double, y: Double, width: Double, height: Double, scale: Double) {
        self.id = id; self.x = x; self.y = y; self.width = width; self.height = height; self.scale = scale
    }
}

public struct VerticalLayoutResult: Equatable, Sendable {
    public let frames: [PageFrame]
    public let contentWidth: Double
    public let contentHeight: Double

    public init(frames: [PageFrame], contentWidth: Double, contentHeight: Double) {
        self.frames = frames
        self.contentWidth = contentWidth
        self.contentHeight = contentHeight
    }

    public static let empty = VerticalLayoutResult(frames: [], contentWidth: 0, contentHeight: 0)
}

/// Continuous vertical stack of pages (like Goodnotes' scroll mode). Pure math, unit-tested.
public enum VerticalPageLayout {
    public static func compute(
        pages: [PageDescriptor],
        viewportWidth: Double,
        maxPageWidth: Double = 900,
        horizontalMargin: Double = 24,
        spacing: Double = 22,
        topInset: Double = 16,
        bottomInset: Double = 140
    ) -> VerticalLayoutResult {
        let usable = max(120, viewportWidth - 2 * horizontalMargin)
        let displayWidth = min(maxPageWidth, usable)
        var y = topInset
        var frames: [PageFrame] = []
        frames.reserveCapacity(pages.count)
        for page in pages {
            let safeWidth = max(page.width, 1)
            let scale = displayWidth / safeWidth
            let height = max(page.height, 1) * scale
            let x = (viewportWidth - displayWidth) / 2
            frames.append(PageFrame(id: page.id, x: x, y: y, width: displayWidth, height: height, scale: scale))
            y += height + spacing
        }
        let contentHeight = (frames.last?.maxY ?? topInset) + bottomInset
        return VerticalLayoutResult(frames: frames, contentWidth: viewportWidth, contentHeight: contentHeight)
    }

    /// Indices of pages intersecting [minY - overscan, maxY + overscan]. Used to keep few canvases alive (4 GB RAM).
    public static func visibleIndices(frames: [PageFrame], minY: Double, maxY: Double, overscan: Double) -> Range<Int> {
        let lo = minY - overscan, hi = maxY + overscan
        guard let first = frames.firstIndex(where: { $0.maxY >= lo }) else { return 0..<0 }
        var end = first
        while end < frames.count, frames[end].y <= hi { end += 1 }
        return first..<max(first, end)
    }

    /// The page the reader is "on": the one containing `centerY`, else the nearest.
    public static func currentIndex(frames: [PageFrame], centerY: Double) -> Int? {
        guard !frames.isEmpty else { return nil }
        if let hit = frames.firstIndex(where: { centerY >= $0.y && centerY <= $0.maxY }) { return hit }
        var best = 0
        var bestDistance = Double.greatestFiniteMagnitude
        for (i, f) in frames.enumerated() {
            let d = min(abs(centerY - f.y), abs(centerY - f.maxY))
            if d < bestDistance { bestDistance = d; best = i }
        }
        return best
    }
}
