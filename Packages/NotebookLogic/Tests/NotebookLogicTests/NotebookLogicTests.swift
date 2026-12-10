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

final class PageDeletionTests: XCTestCase {
    private let ids = (0..<5).map { _ in UUID() } // pages 1...5

    private func plan(_ deleting: [Int], selected: Int?) -> PageDeletionPlan? {
        let result = PageDeletion.plan(orderedIDs: ids, deleting: Set(deleting.map { ids[$0] }), selected: selected.map { ids[$0] })
        if case .success(let p) = result { return p }
        return nil
    }

    func testDeletingPage1DeletesOnlyPage1() {
        let p = plan([0], selected: 0)!
        XCTAssertEqual(p.deletedIDs, [ids[0]])
        XCTAssertEqual(p.survivorIDs, [ids[1], ids[2], ids[3], ids[4]])
        XCTAssertEqual(p.nextSelection, ids[1])
    }

    func testDeletingPage2NeverTouchesPage1() {
        let p = plan([1], selected: 1)!
        XCTAssertEqual(p.deletedIDs, [ids[1]])
        XCTAssertTrue(p.survivorIDs.contains(ids[0]))
        XCTAssertEqual(p.survivorIDs, [ids[0], ids[2], ids[3], ids[4]])
        XCTAssertEqual(p.nextSelection, ids[2])
    }

    func testDeletingMiddlePage() {
        let p = plan([2], selected: 2)!
        XCTAssertEqual(p.deletedIDs, [ids[2]])
        XCTAssertEqual(p.survivorIDs, [ids[0], ids[1], ids[3], ids[4]])
        XCTAssertEqual(p.nextSelection, ids[3])
    }

    func testDeletingLastPageSelectsPrevious() {
        let p = plan([4], selected: 4)!
        XCTAssertEqual(p.deletedIDs, [ids[4]])
        XCTAssertEqual(p.survivorIDs, Array(ids[0...3]))
        XCTAssertEqual(p.nextSelection, ids[3])
    }

    func testEveryPositionDeletesExactlyThatPage() {
        for i in ids.indices {
            let p = plan([i], selected: nil)!
            XCTAssertEqual(p.deletedIDs, [ids[i]], "position \(i)")
            XCTAssertEqual(p.survivorIDs.count, 4)
            XCTAssertFalse(p.survivorIDs.contains(ids[i]))
        }
    }

    func testSelectedPageKeptWhenAnotherPageDeleted() {
        let p = plan([0], selected: 3)!
        XCTAssertEqual(p.nextSelection, ids[3])
    }

    func testMultiDeleteAndSelectionFallsBackToNearest() {
        let p = plan([3, 4], selected: 4)!
        XCTAssertEqual(p.deletedIDs, [ids[3], ids[4]])
        XCTAssertEqual(p.nextSelection, ids[2])
        let q = plan([0, 1], selected: 0)!
        XCTAssertEqual(q.nextSelection, ids[2])
    }

    func testUnknownIDsAreIgnoredAndOrderIsNotPositional() {
        let result = PageDeletion.plan(orderedIDs: ids, deleting: [UUID()], selected: ids[0])
        XCTAssertEqual(result, .failure(.nothingToDelete))
        // Request order does not matter, only IDs.
        let r2 = PageDeletion.plan(orderedIDs: ids, deleting: [ids[3], ids[1]], selected: nil)
        if case .success(let p) = r2 { XCTAssertEqual(p.deletedIDs, [ids[1], ids[3]]) } else { XCTFail() }
    }

    func testDeletingAllPagesIsRejected() {
        XCTAssertEqual(PageDeletion.plan(orderedIDs: ids, deleting: Set(ids), selected: nil), .failure(.wouldDeleteAllPages))
        let one = [UUID()]
        XCTAssertEqual(PageDeletion.plan(orderedIDs: one, deleting: Set(one), selected: one[0]), .failure(.wouldDeleteAllPages))
    }

    func testEmptyRequestRejected() {
        XCTAssertEqual(PageDeletion.plan(orderedIDs: ids, deleting: [], selected: ids[0]), .failure(.nothingToDelete))
    }
}

final class VerticalPageLayoutTests: XCTestCase {
    private func pages(_ n: Int, w: Double = 600, h: Double = 800) -> [PageDescriptor] {
        (0..<n).map { _ in PageDescriptor(id: UUID(), width: w, height: h) }
    }

    func testFramesStackInOrderWithoutOverlap() {
        let p = pages(4)
        let r = VerticalPageLayout.compute(pages: p, viewportWidth: 1000, maxPageWidth: 900, horizontalMargin: 24, spacing: 20, topInset: 10, bottomInset: 100)
        XCTAssertEqual(r.frames.map(\.id), p.map(\.id))
        for (a, b) in zip(r.frames, r.frames.dropFirst()) { XCTAssertEqual(b.y, a.maxY + 20, accuracy: 0.001) }
        XCTAssertEqual(r.frames[0].y, 10)
        XCTAssertEqual(r.contentHeight, r.frames.last!.maxY + 100, accuracy: 0.001)
    }

    func testWidthIsCappedAndCentered() {
        let r = VerticalPageLayout.compute(pages: pages(1), viewportWidth: 1400, maxPageWidth: 900)
        XCTAssertEqual(r.frames[0].width, 900)
        XCTAssertEqual(r.frames[0].x, 250, accuracy: 0.001)
        XCTAssertEqual(r.frames[0].scale, 900.0 / 600.0, accuracy: 0.0001)
    }

    func testNarrowViewportShrinksPages() {
        let r = VerticalPageLayout.compute(pages: pages(1), viewportWidth: 500, horizontalMargin: 24)
        XCTAssertEqual(r.frames[0].width, 452, accuracy: 0.001)
        XCTAssertEqual(r.frames[0].height, 800 * (452.0 / 600.0), accuracy: 0.001)
    }

    func testMixedPageSizesKeepAspect() {
        let p = [PageDescriptor(id: UUID(), width: 612, height: 792), PageDescriptor(id: UUID(), width: 700, height: 700)]
        let r = VerticalPageLayout.compute(pages: p, viewportWidth: 800)
        XCTAssertEqual(r.frames[0].height / r.frames[0].width, 792.0 / 612.0, accuracy: 0.0001)
        XCTAssertEqual(r.frames[1].height / r.frames[1].width, 1.0, accuracy: 0.0001)
    }

    func testEmptyNotebookLayout() {
        let r = VerticalPageLayout.compute(pages: [], viewportWidth: 800, topInset: 16, bottomInset: 140)
        XCTAssertTrue(r.frames.isEmpty)
        XCTAssertEqual(r.contentHeight, 156)
    }

    func testVisibleIndicesWindow() {
        let r = VerticalPageLayout.compute(pages: pages(10), viewportWidth: 800)
        let f = r.frames
        let range = VerticalPageLayout.visibleIndices(frames: f, minY: f[4].y + 10, maxY: f[4].y + 100, overscan: 0)
        XCTAssertEqual(range, 4..<5)
        let withOverscan = VerticalPageLayout.visibleIndices(frames: f, minY: f[4].y + 10, maxY: f[4].y + 100, overscan: 1100)
        XCTAssertTrue(withOverscan.contains(3) && withOverscan.contains(4) && withOverscan.contains(5))
        XCTAssertFalse(withOverscan.contains(0))
        XCTAssertEqual(VerticalPageLayout.visibleIndices(frames: f, minY: 1e9, maxY: 1e9 + 10, overscan: 0).count, 0)
    }

    func testCurrentIndex() {
        let f = VerticalPageLayout.compute(pages: pages(3), viewportWidth: 800).frames
        XCTAssertEqual(VerticalPageLayout.currentIndex(frames: f, centerY: f[1].y + 5), 1)
        XCTAssertEqual(VerticalPageLayout.currentIndex(frames: f, centerY: -500), 0)
        XCTAssertEqual(VerticalPageLayout.currentIndex(frames: f, centerY: 1e9), 2)
        // gap between page 0 and 1 resolves to the nearer page
        let gapY = f[0].maxY + 3
        XCTAssertEqual(VerticalPageLayout.currentIndex(frames: f, centerY: gapY), 0)
        XCTAssertNil(VerticalPageLayout.currentIndex(frames: [], centerY: 0))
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
