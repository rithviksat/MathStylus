import XCTest
@testable import NotebookLogic

final class SortingTests: XCTestCase {
    struct Item { var name: String; var created: Date; var modified: Date; var pinned: Bool }

    private func sorted(_ items: [Item], _ option: SortOption, pinnedFirst: Bool = true) -> [String] {
        Sorting.sort(items, by: option, pinnedFirst: pinnedFirst,
                     name: { $0.name }, created: { $0.created }, modified: { $0.modified }, pinned: { $0.pinned })
            .map(\.name)
    }

    func testNameNaturalOrder() {
        let d = Date()
        let items = ["Ch 10", "Ch 2", "Algebra"].map { Item(name: $0, created: d, modified: d, pinned: false) }
        XCTAssertEqual(sorted(items, .name), ["Algebra", "Ch 2", "Ch 10"])
    }

    func testDatesDescendAndPinnedFirst() {
        let old = Date(timeIntervalSince1970: 1000), new = Date(timeIntervalSince1970: 2000)
        let items = [
            Item(name: "old", created: old, modified: old, pinned: false),
            Item(name: "new", created: new, modified: new, pinned: false),
            Item(name: "pinnedOld", created: old, modified: old, pinned: true)
        ]
        XCTAssertEqual(sorted(items, .modified), ["pinnedOld", "new", "old"])
        XCTAssertEqual(sorted(items, .created, pinnedFirst: false), ["new", "old", "pinnedOld"])
    }

    func testStableForEqualKeys() {
        let d = Date()
        let items = ["b", "a", "c"].map { Item(name: "same", created: d, modified: d, pinned: false) }
            .enumerated().map { Item(name: "same\($0.offset)", created: d, modified: d, pinned: false) }
        XCTAssertEqual(sorted(items, .created), ["same0", "same1", "same2"])
    }
}

final class FolderRulesTests: XCTestCase {
    func testCycleAndSelfMoveRejected() {
        let a = UUID(), b = UUID(), c = UUID()
        // a -> b -> c  (c is a child of b, b child of a)
        let parents: [UUID: UUID] = [b: a, c: b]
        let parentOf: (UUID) -> UUID? = { parents[$0] }
        XCTAssertFalse(FolderRules.canMove(folder: a, to: a, parentOf: parentOf))
        XCTAssertFalse(FolderRules.canMove(folder: a, to: c, parentOf: parentOf))
        XCTAssertTrue(FolderRules.canMove(folder: c, to: a, parentOf: parentOf))
        XCTAssertTrue(FolderRules.canMove(folder: c, to: nil, parentOf: parentOf))
    }

    func testCorruptedCycleDoesNotHang() {
        let a = UUID(), b = UUID(), x = UUID()
        let parents: [UUID: UUID] = [a: b, b: a]
        XCTAssertFalse(FolderRules.canMove(folder: x, to: a, parentOf: { parents[$0] }))
    }
}

final class PageOrderingTests: XCTestCase {
    func testMoveMatchesSwiftUISemantics() {
        XCTAssertEqual(PageOrdering.move(["a", "b", "c", "d"], from: IndexSet(integer: 0), to: 3), ["b", "c", "a", "d"])
        XCTAssertEqual(PageOrdering.move(["a", "b", "c", "d"], from: IndexSet(integer: 3), to: 0), ["d", "a", "b", "c"])
        XCTAssertEqual(PageOrdering.move(["a", "b", "c", "d"], from: IndexSet(integer: 1), to: 4), ["a", "c", "d", "b"])
        XCTAssertEqual(PageOrdering.move(["a", "b", "c", "d"], from: IndexSet([0, 1]), to: 4), ["c", "d", "a", "b"])
    }

    func testInsertAfter() {
        XCTAssertEqual(PageOrdering.insert("x", into: ["a", "b"], after: 0), ["a", "x", "b"])
        XCTAssertEqual(PageOrdering.insert("x", into: ["a", "b"], after: nil), ["a", "b", "x"])
        XCTAssertEqual(PageOrdering.insert("x", into: ["a", "b"], after: 1), ["a", "b", "x"])
    }
}

final class NamingTests: XCTestCase {
    func testCopyNames() {
        XCTAssertEqual(UniqueName.copyName(of: "Algebra", existing: ["Algebra"]), "Algebra copy")
        XCTAssertEqual(UniqueName.copyName(of: "Algebra", existing: ["Algebra", "Algebra copy"]), "Algebra copy 2")
    }

    func testCleaned() {
        XCTAssertEqual(UniqueName.cleaned("  hi  ", fallback: "x"), "hi")
        XCTAssertEqual(UniqueName.cleaned("   ", fallback: "Untitled"), "Untitled")
    }

    func testHexRoundTrip() {
        let rgb = HexColor.parse("#FF8000")!
        XCTAssertEqual(rgb.r, 1, accuracy: 0.001)
        XCTAssertEqual(rgb.g, 128.0 / 255, accuracy: 0.001)
        XCTAssertEqual(HexColor.format(r: rgb.r, g: rgb.g, b: rgb.b), "#FF8000")
        XCTAssertNil(HexColor.parse("nope"))
        XCTAssertNotNil(HexColor.parse("00ff00"))
    }
}

final class TemplateGeometryTests: XCTestCase {
    private func make(_ kind: PageTemplateKind, spacing: Double = 24) -> TemplateGeometry {
        TemplateGeometry.make(kind: kind, width: 612, height: 792, spacing: spacing, margins: .standard)
    }

    func testBlankIsEmpty() {
        XCTAssertEqual(make(.blank), .empty)
    }

    func testLinedHasOnlyHorizontalLinesInsideMargins() {
        let g = make(.lined)
        XCTAssertFalse(g.segments.isEmpty)
        XCTAssertTrue(g.segments.allSatisfy { $0.y1 == $0.y2 })
        XCTAssertTrue(g.segments.allSatisfy { $0.x1 == 36 && $0.x2 == 576 })
        XCTAssertTrue(g.segments.allSatisfy { $0.y1 >= 36 && $0.y1 <= 756 })
    }

    func testGridHasBothDirections() {
        let g = make(.grid)
        XCTAssertTrue(g.segments.contains { $0.y1 == $0.y2 })
        XCTAssertTrue(g.segments.contains { $0.x1 == $0.x2 })
    }

    func testDottedCount() {
        let g = TemplateGeometry.make(kind: .dotted, width: 100, height: 100, spacing: 10,
                                      margins: Insets(top: 0, left: 0, bottom: 0, right: 0))
        XCTAssertEqual(g.dots.count, 121) // 11 x 11 inclusive
        XCTAssertTrue(g.segments.isEmpty)
    }

    func testGraphMajorLinesEveryFifth() {
        let g = TemplateGeometry.make(kind: .graph, width: 200, height: 200, spacing: 10,
                                      margins: Insets(top: 0, left: 0, bottom: 0, right: 0))
        let horizontalMajor = g.segments.filter { $0.y1 == $0.y2 && $0.weight == .major }.map(\.y1)
        XCTAssertEqual(horizontalMajor, [0, 50, 100, 150, 200])
    }

    func testMathGridHasAxes() {
        let g = make(.mathGrid, spacing: 20)
        XCTAssertGreaterThanOrEqual(g.segments.filter { $0.weight == .major }.count, 2)
    }

    func testCornellRegions() {
        let g = make(.cornell)
        // header + summary full-width lines and a cue column line are major
        XCTAssertEqual(g.segments.filter { $0.weight == .major }.count, 3)
    }

    func testWorksheetHeaderAndBlocks() {
        let g = make(.worksheet)
        XCTAssertEqual(g.segments.filter { $0.weight == .major }.count, 2)
        XCTAssertEqual(g.segments.filter { $0.weight == .minor }.count, 4)
    }

    func testDegenerateMarginsGiveEmpty() {
        let g = TemplateGeometry.make(kind: .grid, width: 50, height: 50, spacing: 10,
                                      margins: Insets(top: 30, left: 30, bottom: 30, right: 30))
        XCTAssertEqual(g, .empty)
    }

    func testTinySpacingIsClamped() {
        let g = TemplateGeometry.make(kind: .lined, width: 100, height: 100, spacing: 0,
                                      margins: Insets(top: 0, left: 0, bottom: 0, right: 0))
        XCTAssertEqual(g.segments.count, 26) // 0...100 step 4
    }

    func testPageSizeMatch() {
        XCTAssertEqual(PageSizePreset.match(width: 595, height: 842), .a4)
        XCTAssertNil(PageSizePreset.match(width: 1, height: 1))
    }
}
