import SwiftUI
import UIKit
import PencilKit
import Observation

/// Bridges the SwiftUI notebook screen and the UIKit canvas host.
/// Owns drawing persistence (debounced, serialized off the main thread) and the shared PencilKit tool picker.
@MainActor @Observable
final class NotebookCanvasController {
    // Observable UI state
    var currentPageID: UUID?
    var canUndo = false
    var canRedo = false
    var laserEnabled = false
    var laserColorHex = "#FF3B30"
    var laserWidth: Double = 6
    var toolPaletteVisible = true

    // Wiring (not observed)
    @ObservationIgnored weak var host: PagesScrollView?
    @ObservationIgnored var loadData: ((UUID) -> Data?)?
    @ObservationIgnored var saveData: ((UUID, Data) -> Void)?
    let toolPicker = PKToolPicker()

    @ObservationIgnored private var pending: [UUID: PKDrawing] = [:]
    @ObservationIgnored private var versions: [UUID: Int] = [:]
    @ObservationIgnored private var saveTasks: [UUID: Task<Void, Never>] = [:]
    @ObservationIgnored private var observers: [NSObjectProtocol] = []

    init() {
        let center = NotificationCenter.default
        for name in [Notification.Name.NSUndoManagerDidUndoChange, .NSUndoManagerDidRedoChange, .NSUndoManagerDidCloseUndoGroup] {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                Task { @MainActor in self?.refreshUndoState() }
            })
        }
    }

    deinit {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
    }

    // MARK: Drawings

    /// Latest drawing for a page: unsaved in-memory edits win over what's stored.
    func loadDrawing(_ id: UUID) -> PKDrawing? {
        if let drawing = pending[id] { return drawing }
        guard let data = loadData?(id), !data.isEmpty else { return nil }
        return try? PKDrawing(data: data)
    }

    func drawingChanged(_ id: UUID, _ drawing: PKDrawing) {
        pending[id] = drawing
        versions[id, default: 0] += 1
        refreshUndoState()
        saveTasks[id]?.cancel()
        saveTasks[id] = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 700_000_000)
            if Task.isCancelled { return }
            await self?.persist(id)
        }
    }

    private func persist(_ id: UUID) async {
        guard let drawing = pending[id] else { return }
        let version = versions[id] ?? 0
        // Serializing a big drawing can take a while; never do it on the main thread.
        let data = await Task.detached(priority: .utility) { drawing.dataRepresentation() }.value
        saveData?(id, data)
        if versions[id] == version { pending[id] = nil; saveTasks[id] = nil }
    }

    /// Forget unsaved edits for pages that were deleted so they can never be written back.
    func discard(_ ids: Set<UUID>) {
        for id in ids {
            saveTasks[id]?.cancel()
            saveTasks[id] = nil
            pending[id] = nil
            versions[id] = nil
        }
    }

    /// Synchronously writes every unsaved drawing. Called when leaving the notebook or backgrounding the app.
    func flushAll() {
        for task in saveTasks.values { task.cancel() }
        saveTasks.removeAll()
        for (id, drawing) in pending { saveData?(id, drawing.dataRepresentation()) }
        pending.removeAll()
    }

    // MARK: Undo / redo

    private var activeUndoManager: UndoManager? { host?.activePage?.canvas.undoManager }

    func refreshUndoState() {
        let manager = activeUndoManager
        let undo = manager?.canUndo ?? false, redo = manager?.canRedo ?? false
        if undo != canUndo { canUndo = undo }
        if redo != canRedo { canRedo = redo }
    }

    func undo() { activeUndoManager?.undo(); refreshUndoState() }
    func redo() { activeUndoManager?.redo(); refreshUndoState() }

    // MARK: Tools

    func setLaser(_ on: Bool) {
        laserEnabled = on
        host?.applyLaser(enabled: on, color: UIColor(hex: laserColorHex), width: CGFloat(laserWidth))
    }

    func updateLaserStyle() {
        host?.applyLaser(enabled: laserEnabled, color: UIColor(hex: laserColorHex), width: CGFloat(laserWidth))
    }

    func setToolPalette(visible: Bool) {
        toolPaletteVisible = visible
        host?.applyToolPaletteVisibility()
    }

    // MARK: Navigation

    func scrollTo(_ id: UUID, animated: Bool = true) {
        currentPageID = id
        host?.scroll(to: id, animated: animated)
    }
}
