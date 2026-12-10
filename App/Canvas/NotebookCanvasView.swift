import SwiftUI
import PencilKit

/// UIKit container: the paged scroll view plus the laser overlay and its Pencil-only recognizer.
final class CanvasHostView: UIView {
    let scroll = PagesScrollView()
    let laser = LaserOverlayView()
    private let tracker = PencilTrackerGesture(target: nil, action: nil)

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .clear
        addSubview(scroll)
        addSubview(laser)
        scroll.laserOverlay = laser
        tracker.trackingView = laser
        tracker.isEnabled = false // only active in laser mode so it can never interfere with writing
        tracker.onPoint = { [weak self] point, phase in self?.laser.handle(point, phase: phase) }
        scroll.onLaserModeChanged = { [weak self] on in self?.tracker.isEnabled = on }
        addGestureRecognizer(tracker)
    }
    required init?(coder: NSCoder) { fatalError("not used") }

    override func layoutSubviews() {
        super.layoutSubviews()
        scroll.frame = bounds
        laser.frame = bounds
    }
}

struct NotebookCanvasView: UIViewRepresentable {
    let specs: [PageSpec]
    let controller: NotebookCanvasController
    let fingerDrawing: Bool

    func makeUIView(context: Context) -> CanvasHostView {
        let host = CanvasHostView()
        host.scroll.controller = controller
        controller.host = host.scroll
        return host
    }

    func updateUIView(_ host: CanvasHostView, context: Context) {
        host.scroll.controller = controller
        controller.host = host.scroll
        host.scroll.update(specs: specs, drawingPolicy: fingerDrawing ? .anyInput : .pencilOnly)
    }

    static func dismantleUIView(_ host: CanvasHostView, coordinator: ()) {
        if let canvas = host.scroll.activePage?.canvas {
            host.scroll.controller?.toolPicker.setVisible(false, forFirstResponder: canvas)
        }
    }
}
