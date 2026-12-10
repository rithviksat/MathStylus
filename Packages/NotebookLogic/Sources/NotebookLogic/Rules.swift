import Foundation

public enum FolderRules {
    /// Returns true if `folder` may be moved under `newParent` (nil = root).
    /// Prevents moving a folder into itself or into one of its own descendants.
    public static func canMove(folder: UUID, to newParent: UUID?, parentOf: (UUID) -> UUID?) -> Bool {
        guard let newParent else { return true }
        var current: UUID? = newParent
        var steps = 0
        while let id = current {
            if id == folder { return false }
            current = parentOf(id)
            steps += 1
            if steps > 10_000 { return false } // corrupted cycle guard
        }
        return true
    }
}

public enum PageOrdering {
    /// Same semantics as SwiftUI's `onMove`: `destination` is an offset in the ORIGINAL array.
    public static func move<T>(_ items: [T], from source: IndexSet, to destination: Int) -> [T] {
        let valid = source.filter { items.indices.contains($0) }
        let moving = valid.map { items[$0] }
        var result = items.enumerated().filter { !valid.contains($0.offset) }.map { $0.element }
        let removedBefore = valid.filter { $0 < destination }.count
        let index = max(0, min(result.count, destination - removedBefore))
        result.insert(contentsOf: moving, at: index)
        return result
    }

    /// Inserts `item` after position `index` (nil = append at end).
    public static func insert<T>(_ item: T, into items: [T], after index: Int?) -> [T] {
        var result = items
        if let index, result.indices.contains(index) {
            result.insert(item, at: index + 1)
        } else {
            result.append(item)
        }
        return result
    }
}

public enum UniqueName {
    /// "Notes" -> "Notes copy" -> "Notes copy 2" ... avoiding names in `existing`.
    public static func copyName(of base: String, existing: [String]) -> String {
        let taken = Set(existing)
        let first = "\(base) copy"
        if !taken.contains(first) { return first }
        var n = 2
        while taken.contains("\(base) copy \(n)") { n += 1 }
        return "\(base) copy \(n)"
    }

    public static func cleaned(_ raw: String, fallback: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? fallback : trimmed
    }
}

public enum HexColor {
    public static func parse(_ hex: String) -> (r: Double, g: Double, b: Double)? {
        var s = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.hasPrefix("#") { s.removeFirst() }
        guard s.count == 6, let value = UInt32(s, radix: 16) else { return nil }
        return (
            Double((value >> 16) & 0xFF) / 255,
            Double((value >> 8) & 0xFF) / 255,
            Double(value & 0xFF) / 255
        )
    }

    public static func format(r: Double, g: Double, b: Double) -> String {
        func c(_ x: Double) -> Int { Int((max(0, min(1, x)) * 255).rounded()) }
        return String(format: "#%02X%02X%02X", c(r), c(g), c(b))
    }
}
