import XCTest
import SwiftData
import NotebookLogic
@testable import MathStylus

/// Runs the REAL LibraryService against an in-memory SwiftData store.
@MainActor
final class LibraryServiceTests: XCTestCase {
    private var container: ModelContainer!
    private var context: ModelContext!

    override func setUp() async throws {
        let config = ModelConfiguration(isStoredInMemoryOnly: true)
        container = try ModelContainer(for: Folder.self, Notebook.self, Page.self, configurations: config)
        context = container.mainContext
    }

    /// Notebook with `count` pages; each page carries unique "handwriting" bytes so we can prove content stays attached.
    private func makeNotebook(pages count: Int) -> (Notebook, [UUID]) {
        let nb = LibraryService.createNotebook(title: "Test", coverColorHex: "#3B5BDB", coverImageData: nil, template: .lined, folder: nil, in: context)
        for _ in 1..<count { LibraryService.addPage(to: nb, after: nb.sortedPages.last, in: context) }
        for (i, page) in nb.sortedPages.enumerated() { page.drawingData = Data("drawing-\(i + 1)".utf8) }
        LibraryService.save(context)
        return (nb, nb.sortedPages.map(\.id))
    }

    private func content(_ nb: Notebook) -> [String] {
        nb.sortedPages.map { String(decoding: $0.drawingData ?? Data(), as: UTF8.self) }
    }

    func testDeletePage1RemovesOnlyPage1() {
        let (nb, ids) = makeNotebook(pages: 5)
        let result = LibraryService.deletePages(ids: [ids[0]], from: nb, selected: ids[0], in: context)
        guard case .success(let plan) = result else { return XCTFail("expected success") }
        XCTAssertEqual(nb.sortedPages.map(\.id), Array(ids[1...]))
        XCTAssertEqual(content(nb), ["drawing-2", "drawing-3", "drawing-4", "drawing-5"])
        XCTAssertEqual(plan.nextSelection, ids[1])
    }

    func testDeletePage2KeepsPage1AndOthers() {
        let (nb, ids) = makeNotebook(pages: 5)
        LibraryService.deletePages(ids: [ids[1]], from: nb, selected: ids[1], in: context)
        XCTAssertEqual(nb.sortedPages.map(\.id), [ids[0], ids[2], ids[3], ids[4]])
        XCTAssertEqual(content(nb), ["drawing-1", "drawing-3", "drawing-4", "drawing-5"])
    }

    func testDeleteMiddlePage() {
        let (nb, ids) = makeNotebook(pages: 5)
        LibraryService.deletePages(ids: [ids[2]], from: nb, selected: nil, in: context)
        XCTAssertEqual(content(nb), ["drawing-1", "drawing-2", "drawing-4", "drawing-5"])
    }

    func testDeleteLastPage() {
        let (nb, ids) = makeNotebook(pages: 5)
        let result = LibraryService.deletePages(ids: [ids[4]], from: nb, selected: ids[4], in: context)
        guard case .success(let plan) = result else { return XCTFail("expected success") }
        XCTAssertEqual(content(nb), ["drawing-1", "drawing-2", "drawing-3", "drawing-4"])
        XCTAssertEqual(plan.nextSelection, ids[3])
    }

    func testEveryPageCanBeDeletedIndividually() {
        for target in 0..<4 {
            let (nb, ids) = makeNotebook(pages: 4)
            LibraryService.deletePages(ids: [ids[target]], from: nb, selected: nil, in: context)
            XCTAssertEqual(nb.pages.count, 3)
            XCTAssertFalse(nb.pages.contains { $0.id == ids[target] }, "page \(target + 1) should be gone")
            for (i, id) in ids.enumerated() where i != target {
                XCTAssertTrue(nb.pages.contains { $0.id == id }, "page \(i + 1) must survive deleting page \(target + 1)")
            }
        }
    }

    func testOrderIndicesStayContiguousAfterDelete() {
        let (nb, ids) = makeNotebook(pages: 6)
        LibraryService.deletePages(ids: [ids[1], ids[4]], from: nb, selected: nil, in: context)
        XCTAssertEqual(nb.sortedPages.map(\.orderIndex), [0, 1, 2, 3])
    }

    func testCannotDeleteLastRemainingPage() {
        let (nb, ids) = makeNotebook(pages: 1)
        let result = LibraryService.deletePages(ids: [ids[0]], from: nb, selected: ids[0], in: context)
        XCTAssertEqual(result, .failure(.wouldDeleteAllPages))
        XCTAssertEqual(nb.pages.count, 1)
    }

    func testCannotDeleteEveryPageAtOnce() {
        let (nb, ids) = makeNotebook(pages: 3)
        let result = LibraryService.deletePages(ids: Set(ids), from: nb, selected: nil, in: context)
        XCTAssertEqual(result, .failure(.wouldDeleteAllPages))
        XCTAssertEqual(nb.pages.count, 3)
    }

    func testPagesOfOtherNotebooksUntouched() {
        let (a, aIDs) = makeNotebook(pages: 3)
        let (b, bIDs) = makeNotebook(pages: 3)
        LibraryService.deletePages(ids: [aIDs[0]], from: a, selected: nil, in: context)
        XCTAssertEqual(b.sortedPages.map(\.id), bIDs)
        // An ID from another notebook is ignored, not deleted.
        let result = LibraryService.deletePages(ids: [bIDs[0]], from: a, selected: nil, in: context)
        XCTAssertEqual(result, .failure(.nothingToDelete))
        XCTAssertEqual(b.pages.count, 3)
    }

    func testReorderPreservesIdentityAndContent() {
        let (nb, ids) = makeNotebook(pages: 4)
        LibraryService.reorderPages(in: nb, from: IndexSet(integer: 0), to: 4, context: context)
        XCTAssertEqual(nb.sortedPages.map(\.id), [ids[1], ids[2], ids[3], ids[0]])
        XCTAssertEqual(content(nb), ["drawing-2", "drawing-3", "drawing-4", "drawing-1"])
    }

    func testDuplicatePageCopiesDrawingIntoNewPage() {
        let (nb, ids) = makeNotebook(pages: 2)
        let copy = LibraryService.duplicate(page: nb.sortedPages[0], in: context)
        XCTAssertNotNil(copy)
        XCTAssertNotEqual(copy?.id, ids[0])
        XCTAssertEqual(content(nb), ["drawing-1", "drawing-1", "drawing-2"])
    }

    func testChangingTemplateKeepsDrawing() {
        let (nb, _) = makeNotebook(pages: 1)
        let page = nb.sortedPages[0]
        page.template = .graph
        page.backgroundHex = "#112233"
        XCTAssertEqual(page.drawingData, Data("drawing-1".utf8))
    }
}
