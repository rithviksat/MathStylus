import Foundation

public enum SortOption: String, CaseIterable, Codable, Sendable {
    case name
    case created
    case modified

    public var label: String {
        switch self {
        case .name: return "Name"
        case .created: return "Date Created"
        case .modified: return "Last Modified"
        }
    }
}

public enum Sorting {
    /// Sorts items. Names ascend (natural/localized order); dates descend (newest first).
    /// Pinned items come first when `pinnedFirst` is true. The sort is stable.
    public static func sort<T>(
        _ items: [T],
        by option: SortOption,
        pinnedFirst: Bool = true,
        name: (T) -> String,
        created: (T) -> Date,
        modified: (T) -> Date,
        pinned: (T) -> Bool
    ) -> [T] {
        let indexed = items.enumerated().map { ($0.offset, $0.element) }
        let sorted = indexed.sorted { lhs, rhs in
            let a = lhs.1, b = rhs.1
            if pinnedFirst, pinned(a) != pinned(b) { return pinned(a) }
            switch option {
            case .name:
                let result = name(a).localizedStandardCompare(name(b))
                if result != .orderedSame { return result == .orderedAscending }
            case .created:
                if created(a) != created(b) { return created(a) > created(b) }
            case .modified:
                if modified(a) != modified(b) { return modified(a) > modified(b) }
            }
            return lhs.0 < rhs.0
        }
        return sorted.map { $0.1 }
    }
}
