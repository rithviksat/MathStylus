import Foundation

public enum PageDeletionError: Error, Equatable, Sendable {
    case nothingToDelete
    case wouldDeleteAllPages
}

public struct PageDeletionPlan: Equatable, Sendable {
    /// Exactly the pages that will be deleted, in notebook order.
    public let deletedIDs: [UUID]
    /// Every other page, in the same order they had before. Their identity never changes.
    public let survivorIDs: [UUID]
    /// Which page should be shown afterwards (never a deleted page).
    public let nextSelection: UUID
}

public enum PageDeletion {
    /// Pure, ID-based planning of a page deletion. Positions are never used to pick targets:
    /// only IDs the caller explicitly names are deleted; unknown IDs are ignored.
    ///
    /// - A notebook must keep at least one page, so deleting every page is rejected.
    /// - If the selected page survives it stays selected.
    /// - Otherwise selection moves to the nearest following survivor, else the nearest preceding one.
    public static func plan(
        orderedIDs: [UUID],
        deleting requested: Set<UUID>,
        selected: UUID?
    ) -> Result<PageDeletionPlan, PageDeletionError> {
        let targets = Set(orderedIDs.filter { requested.contains($0) })
        guard !targets.isEmpty else { return .failure(.nothingToDelete) }
        guard targets.count < orderedIDs.count else { return .failure(.wouldDeleteAllPages) }

        let deleted = orderedIDs.filter { targets.contains($0) }
        let survivors = orderedIDs.filter { !targets.contains($0) }

        let next: UUID
        if let selected, !targets.contains(selected), survivors.contains(selected) {
            next = selected
        } else if let selected, let index = orderedIDs.firstIndex(of: selected) {
            let after = orderedIDs[index...].first { !targets.contains($0) }
            let before = orderedIDs[..<index].last { !targets.contains($0) }
            next = after ?? before ?? survivors[0]
        } else {
            next = survivors[0]
        }
        return .success(PageDeletionPlan(deletedIDs: deleted, survivorIDs: survivors, nextSelection: next))
    }
}
