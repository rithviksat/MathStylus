import Foundation
import SwiftData
import NotebookLogic

/// All structural edits to folders, notebooks and pages go through here so rules
/// (ordering, cycle prevention, minimum one page) live in exactly one place.
@MainActor
enum LibraryService {

    // MARK: Folders

    @discardableResult
    static func createFolder(name: String, parent: Folder?, iconName: String, colorHex: String, in context: ModelContext) -> Folder {
        let folder = Folder(name: UniqueName.cleaned(name, fallback: "Untitled Folder"), parent: parent, iconName: iconName, colorHex: colorHex)
        context.insert(folder)
        folder.parent = parent
        save(context)
        return folder
    }

    /// Returns false if the move would create a cycle.
    @discardableResult
    static func move(folder: Folder, to newParent: Folder?, in context: ModelContext) -> Bool {
        let ok = FolderRules.canMove(folder: folder.id, to: newParent?.id) { id in
            findFolder(id: id, in: context)?.parent?.id
        }
        guard ok else { return false }
        folder.parent = newParent
        folder.modifiedAt = Date()
        save(context)
        return true
    }

    static func delete(folder: Folder, in context: ModelContext) {
        context.delete(folder) // cascades to subfolders, notebooks, pages
        save(context)
    }

    private static func findFolder(id: UUID, in context: ModelContext) -> Folder? {
        var descriptor = FetchDescriptor<Folder>(predicate: #Predicate { $0.id == id })
        descriptor.fetchLimit = 1
        return try? context.fetch(descriptor).first
    }

    // MARK: Notebooks

    @discardableResult
    static func createNotebook(title: String, coverColorHex: String, coverImageData: Data?, template: PageTemplateKind, folder: Folder?, in context: ModelContext) -> Notebook {
        let notebook = Notebook(title: UniqueName.cleaned(title, fallback: "Untitled Notebook"), coverColorHex: coverColorHex)
        notebook.coverImageData = coverImageData
        context.insert(notebook)
        notebook.folder = folder
        let page = Page(orderIndex: 0, template: template)
        context.insert(page)
        page.notebook = notebook
        save(context)
        return notebook
    }

    @discardableResult
    static func duplicate(notebook: Notebook, in context: ModelContext) -> Notebook {
        let siblings = (notebook.folder?.notebooks ?? []).map(\.title)
        let copy = Notebook(title: UniqueName.copyName(of: notebook.title, existing: siblings), coverColorHex: notebook.coverColorHex)
        copy.coverImageData = notebook.coverImageData
        context.insert(copy)
        copy.folder = notebook.folder
        for page in notebook.sortedPages {
            let newPage = clone(page)
            context.insert(newPage)
            newPage.notebook = copy
        }
        save(context)
        return copy
    }

    static func move(notebook: Notebook, to folder: Folder?, in context: ModelContext) {
        notebook.folder = folder
        notebook.touch()
        save(context)
    }

    static func delete(notebook: Notebook, in context: ModelContext) {
        context.delete(notebook)
        save(context)
    }

    static func markOpened(_ notebook: Notebook, in context: ModelContext) {
        notebook.lastOpenedAt = Date()
        save(context)
    }

    // MARK: Pages

    /// Inserts a new page after `after` (or at the end). The new page inherits paper from `after`
    /// unless a template is given.
    @discardableResult
    static func addPage(to notebook: Notebook, after: Page?, template: PageTemplateKind? = nil, in context: ModelContext) -> Page {
        let ordered = notebook.sortedPages
        let afterIndex = after.flatMap { page in ordered.firstIndex { $0.id == page.id } }
        let page = Page(orderIndex: ordered.count, template: template ?? after?.template ?? .lined)
        if let after, template == nil { page.copyAppearance(from: after) }
        context.insert(page)
        page.notebook = notebook
        notebook.applyOrder(PageOrdering.insert(page, into: ordered, after: afterIndex))
        notebook.touch()
        save(context)
        return page
    }

    @discardableResult
    static func duplicate(page: Page, in context: ModelContext) -> Page? {
        guard let notebook = page.notebook else { return nil }
        let ordered = notebook.sortedPages
        let index = ordered.firstIndex { $0.id == page.id }
        let copy = clone(page)
        context.insert(copy)
        copy.notebook = notebook
        notebook.applyOrder(PageOrdering.insert(copy, into: ordered, after: index))
        notebook.touch()
        save(context)
        return copy
    }

    /// Deletes exactly the pages whose IDs are given (never by position) and nothing else.
    /// Rejected (returns the error, deletes nothing) if it would remove every page.
    /// On success returns the plan, including which page to show next.
    @discardableResult
    static func deletePages(ids: Set<UUID>, from notebook: Notebook, selected: UUID?, in context: ModelContext) -> Result<PageDeletionPlan, PageDeletionError> {
        let ordered = notebook.sortedPages
        let result = PageDeletion.plan(orderedIDs: ordered.map(\.id), deleting: ids, selected: selected)
        guard case .success(let plan) = result else { return result }

        let doomed = Set(plan.deletedIDs)
        for page in ordered where doomed.contains(page.id) { context.delete(page) }
        // Survivors keep their identity and content; only their orderIndex is renumbered 0...n-1.
        notebook.applyOrder(ordered.filter { !doomed.contains($0.id) })
        notebook.touch()
        save(context)
        AppLog.info("Deleted \(doomed.count) page(s); \(plan.survivorIDs.count) remain")
        return result
    }

    static func reorderPages(in notebook: Notebook, from source: IndexSet, to destination: Int, context: ModelContext) {
        notebook.applyOrder(PageOrdering.move(notebook.sortedPages, from: source, to: destination))
        notebook.touch()
        save(context)
    }

    /// Moves pages to the end of another notebook (keeps source with at least one page).
    static func move(pages: [Page], from source: Notebook, to destination: Notebook, in context: ModelContext) {
        guard source.id != destination.id else { return }
        let ids = Set(pages.map(\.id))
        let sourceOrdered = source.sortedPages
        var moving = sourceOrdered.filter { ids.contains($0.id) }
        if moving.count >= sourceOrdered.count { moving.removeLast(moving.count - (sourceOrdered.count - 1)) }
        let movingIDs = Set(moving.map(\.id))
        var destOrdered = destination.sortedPages
        for page in moving {
            page.notebook = destination
            destOrdered.append(page)
        }
        destination.applyOrder(destOrdered)
        source.applyOrder(sourceOrdered.filter { !movingIDs.contains($0.id) })
        source.touch(); destination.touch()
        save(context)
    }

    private static func clone(_ page: Page) -> Page {
        let copy = Page(orderIndex: page.orderIndex, template: page.template)
        copy.copyAppearance(from: page)
        copy.title = page.title
        copy.drawingData = page.drawingData
        return copy
    }

    // MARK: Saving

    static func save(_ context: ModelContext) {
        do { try context.save() } catch {
            AppLog.error("Save failed: \(error)")
        }
    }
}
