import UIKit
import PencilKit
import NotebookLogic

/// Continuous vertical stack of pages with pinch-zoom. Fingers scroll/zoom, Apple Pencil writes.
/// Only pages near the viewport have live PencilKit canvases (memory on a 4 GB iPad).
final class PagesScrollView: UIScrollView, UIScrollViewDelegate {
    weak var controller: NotebookCanvasController?

    private let container = UIView()
    private var specs: [PageSpec] = []
    private var layout = VerticalLayoutResult(frames: [], contentWidth: 0, contentHeight: 0)
    private var live: [UUID: PageCanvasView] = [:]
    private var lastWidth: CGFloat = 0
    private var policy: PKCanvasViewDrawingPolicy = .pencilOnly
    private var laserOn = false
    private var isProgrammaticScroll = false
    private var pendingScrollID: UUID?
    private(set) var activePage: PageCanvasView?

    override init(frame: CGRect) {
        super.init(frame: frame)
        delegate = self
        minimumZoomScale = 1
        maximumZoomScale = 4
        bouncesZoom = true
        alwaysBounceVertical = true
        showsHorizontalScrollIndicator = false
        backgroundColor = .clear
        contentInsetAdjustmentBehavior = .never
        container.backgroundColor = .clear
        addSubview(container)

        // Pencil must never scroll the page: only fingers (and trackpad/mouse) pan.
        panGestureRecognizer.allowedTouchTypes = [
            NSNumber(value: UITouch.TouchType.direct.rawValue),
            NSNumber(value: UITouch.TouchType.indirect.rawValue),
            NSNumber(value: UITouch.TouchType.indirectPointer.rawValue)
        ]
        pinchGestureRecognizer?.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.direct.rawValue)]

        let doubleTap = UITapGestureRecognizer(target: self, action: #selector(handleDoubleTap(_:)))
        doubleTap.numberOfTapsRequired = 2
        doubleTap.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.direct.rawValue)]
        addGestureRecognizer(doubleTap)
    }
    required init?(coder: NSCoder) { fatalError("not used") }

    // MARK: Updates from SwiftUI

    func update(specs new: [PageSpec], drawingPolicy: PKCanvasViewDrawingPolicy) {
        if drawingPolicy != policy {
            policy = drawingPolicy
            panGestureRecognizer.minimumNumberOfTouches = (drawingPolicy == .pencilOnly) ? 1 : 2
            live.values.forEach { $0.canvas.drawingPolicy = drawingPolicy }
        }
        let newIDs = Set(new.map(\.id))
        for (id, view) in live where !newIDs.contains(id) { retire(view) }
        specs = new
        for view in live.values {
            if let spec = new.first(where: { $0.id == view.pageID }), spec.appearance != view.appearance {
                view.applyAppearance(spec.appearance)
            }
        }
        relayout()
        if let id = pendingScrollID, layout.frames.contains(where: { $0.id == id }) {
            pendingScrollID = nil
            scroll(to: id, animated: true)
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        if abs(bounds.width - lastWidth) > 0.5 { relayout() }
    }

    private func relayout() {
        guard bounds.width > 0 else { return }
        lastWidth = bounds.width
        let zoom = zoomScale
        if zoom != 1 { setZoomScale(1, animated: false) }
        layout = VerticalPageLayout.compute(
            pages: specs.map { PageDescriptor(id: $0.id, width: $0.appearance.pageWidth, height: $0.appearance.pageHeight) },
            viewportWidth: Double(bounds.width)
        )
        container.transform = .identity
        container.frame = CGRect(x: 0, y: 0, width: layout.contentWidth, height: layout.contentHeight)
        contentSize = container.frame.size
        for frame in layout.frames { if let view = live[frame.id] { position(view, frame) } }
        updateVisiblePages()
        if zoom != 1 { setZoomScale(zoom, animated: false) }
        for frame in layout.frames { live[frame.id]?.setRasterScale(rasterFactor(layoutScale: frame.scale)) }
    }

    private func position(_ view: PageCanvasView, _ frame: PageFrame) {
        let a = view.appearance
        view.transform = .identity
        view.bounds = CGRect(x: 0, y: 0, width: a.pageWidth, height: a.pageHeight)
        view.center = CGPoint(x: frame.x + frame.width / 2, y: frame.y + frame.height / 2)
        view.transform = CGAffineTransform(scaleX: frame.scale, y: frame.scale)
        view.setRasterScale(rasterFactor(layoutScale: frame.scale))
    }

    private func rasterFactor(layoutScale: Double) -> CGFloat {
        let screen = window?.screen.scale ?? traitCollection.displayScale
        return screen * CGFloat(layoutScale) * zoomScale
    }

    // MARK: Live page management

    private func updateVisiblePages() {
        guard !layout.frames.isEmpty else {
            live.values.forEach(retire)
            return
        }
        let z = Double(zoomScale)
        let minY = Double(contentOffset.y) / z
        let maxY = Double(contentOffset.y + bounds.height) / z
        let range = VerticalPageLayout.visibleIndices(frames: layout.frames, minY: minY, maxY: maxY, overscan: Double(bounds.height) / z)
        let wanted = Set(layout.frames[range].map(\.id))
        for (id, view) in live where !wanted.contains(id) { retire(view) }
        for index in range {
            let frame = layout.frames[index]
            guard live[frame.id] == nil, let spec = specs.first(where: { $0.id == frame.id }) else { continue }
            makeLive(spec, frame)
        }
        if activePage == nil, let first = range.first.flatMap({ live[layout.frames[$0].id] }) { activate(first) }
    }

    private func makeLive(_ spec: PageSpec, _ frame: PageFrame) {
        let view = PageCanvasView(spec: spec, drawing: controller?.loadDrawing(spec.id), policy: policy)
        view.onDrawingChanged = { [weak self] id, drawing in self?.controller?.drawingChanged(id, drawing) }
        view.onBeganUsingTool = { [weak self] page in self?.activate(page) }
        view.canvas.isUserInteractionEnabled = !laserOn
        container.addSubview(view)
        live[spec.id] = view
        position(view, frame)
        if let picker = controller?.toolPicker {
            picker.addObserver(view.canvas)
            if let tool = activePage?.canvas.tool { view.canvas.tool = tool }
        }
    }

    private func retire(_ view: PageCanvasView) {
        controller?.toolPicker.removeObserver(view.canvas)
        view.canvas.resignFirstResponder()
        view.removeFromSuperview()
        live[view.pageID] = nil
        if activePage === view {
            activePage = nil
            if let next = live.values.first { activate(next) }
        }
    }

    // MARK: Active canvas / tool palette

    func activate(_ page: PageCanvasView) {
        guard activePage !== page else { return }
        activePage = page
        DispatchQueue.main.async { [weak self, weak page] in
            guard let self, let page, self.activePage === page, page.window != nil else { return }
            page.canvas.becomeFirstResponder()
            self.controller?.toolPicker.setVisible(self.controller?.toolPaletteVisible ?? true && !self.laserOn, forFirstResponder: page.canvas)
            self.controller?.refreshUndoState()
        }
    }

    func applyToolPaletteVisibility() {
        guard let page = activePage, let controller else { return }
        controller.toolPicker.setVisible(controller.toolPaletteVisible && !laserOn, forFirstResponder: page.canvas)
        if controller.toolPaletteVisible && !laserOn { page.canvas.becomeFirstResponder() }
    }

    // MARK: Laser

    var laserOverlay: LaserOverlayView?
    var onLaserModeChanged: ((Bool) -> Void)?

    func applyLaser(enabled: Bool, color: UIColor, width: CGFloat) {
        laserOn = enabled
        onLaserModeChanged?(enabled)
        laserOverlay?.color = color
        laserOverlay?.lineWidth = width
        if !enabled { laserOverlay?.reset() }
        live.values.forEach { $0.canvas.isUserInteractionEnabled = !enabled }
        applyToolPaletteVisibility()
    }

    // MARK: Navigation

    func scroll(to id: UUID, animated: Bool) {
        guard let frame = layout.frames.first(where: { $0.id == id }) else {
            pendingScrollID = id
            return
        }
        let z = zoomScale
        let maxOffset = max(0, contentSize.height - bounds.height)
        let target = min(max(0, CGFloat(frame.y) * z - 14), maxOffset)
        let moves = abs(contentOffset.y - target) > 0.5
        isProgrammaticScroll = animated && moves
        setContentOffset(CGPoint(x: contentOffset.x, y: target), animated: animated && moves)
        if !(animated && moves) { updateVisiblePages() }
    }

    @objc private func handleDoubleTap(_ gesture: UITapGestureRecognizer) {
        guard policy == .pencilOnly else { return }
        if zoomScale > 1.05 {
            setZoomScale(1, animated: true)
        } else {
            let point = gesture.location(in: container)
            let size = CGSize(width: bounds.width / 2, height: bounds.height / 2)
            zoom(to: CGRect(x: point.x - size.width / 2, y: point.y - size.height / 2, width: size.width, height: size.height), animated: true)
        }
    }

    // MARK: UIScrollViewDelegate

    func viewForZooming(in scrollView: UIScrollView) -> UIView? { container }

    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        updateVisiblePages()
        guard !isProgrammaticScroll else { return }
        let z = Double(zoomScale)
        let centerY = (Double(contentOffset.y) + Double(bounds.height) * 0.4) / z
        if let index = VerticalPageLayout.currentIndex(frames: layout.frames, centerY: centerY) {
            let id = layout.frames[index].id
            if controller?.currentPageID != id { controller?.currentPageID = id }
        }
    }

    func scrollViewDidEndScrollingAnimation(_ scrollView: UIScrollView) { isProgrammaticScroll = false }

    func scrollViewWillBeginDragging(_ scrollView: UIScrollView) { isProgrammaticScroll = false }

    func scrollViewDidEndZooming(_ scrollView: UIScrollView, with view: UIView?, atScale scale: CGFloat) {
        for frame in layout.frames { if let view = live[frame.id] { view.setRasterScale(rasterFactor(layoutScale: frame.scale)) } }
        updateVisiblePages()
    }

    func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) { activateCenterPage() }

    func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
        if !decelerate { activateCenterPage() }
    }

    /// The page in the middle of the screen becomes the target of the tool palette and undo.
    private func activateCenterPage() {
        let z = Double(zoomScale)
        let centerY = (Double(contentOffset.y) + Double(bounds.height) * 0.5) / z
        guard let index = VerticalPageLayout.currentIndex(frames: layout.frames, centerY: centerY),
              let page = live[layout.frames[index].id] else { return }
        activate(page)
    }
}
