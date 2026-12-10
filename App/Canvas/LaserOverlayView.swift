import UIKit
import UIKit.UIGestureRecognizerSubclass

/// Recognizes ONLY Apple Pencil touches and reports them. Used for the laser pointer so fingers still scroll/zoom.
final class PencilTrackerGesture: UIGestureRecognizer {
    var onPoint: ((CGPoint, UITouch.Phase) -> Void)?
    weak var trackingView: UIView?

    override init(target: Any?, action: Selector?) {
        super.init(target: target, action: action)
        allowedTouchTypes = [NSNumber(value: UITouch.TouchType.pencil.rawValue)]
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
    }

    private func report(_ touches: Set<UITouch>, _ event: UIEvent?, _ phase: UITouch.Phase) {
        guard let touch = touches.first, let view = trackingView else { return }
        let samples = event?.coalescedTouches(for: touch) ?? [touch]
        for t in samples { onPoint?(t.location(in: view), phase) }
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        state = .began
        report(touches, event, .began)
    }
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        state = .changed
        report(touches, event, .moved)
    }
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        report(touches, event, .ended)
        state = .ended
    }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        report(touches, event, .cancelled)
        state = .cancelled
    }
}

/// Temporary glowing trail that fades out. Purely visual: it never touches the page or the drawing.
final class LaserOverlayView: UIView {
    var color: UIColor = UIColor(red: 1, green: 0.23, blue: 0.19, alpha: 1)
    var lineWidth: CGFloat = 6
    var fadeDuration: TimeInterval = 0.9

    private struct Sample { var point: CGPoint; var time: CFTimeInterval; var breakBefore: Bool }
    private var samples: [Sample] = []
    private var penDown = false
    private var displayLink: CADisplayLink?
    private var dirty: CGRect = .null

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        isOpaque = false
        backgroundColor = .clear
    }
    required init?(coder: NSCoder) { fatalError("not used") }

    func handle(_ point: CGPoint, phase: UITouch.Phase) {
        let now = CACurrentMediaTime()
        switch phase {
        case .began:
            penDown = true
            samples.append(Sample(point: point, time: now, breakBefore: true))
        case .moved:
            samples.append(Sample(point: point, time: now, breakBefore: false))
        default:
            penDown = false
        }
        invalidate(around: point)
        startLink()
    }

    func reset() {
        samples.removeAll(); penDown = false
        stopLink()
        setNeedsDisplay()
    }

    private func invalidate(around p: CGPoint) {
        let pad = lineWidth * 4
        dirty = dirty.union(CGRect(x: p.x - pad, y: p.y - pad, width: pad * 2, height: pad * 2))
    }

    private func startLink() {
        guard displayLink == nil else { return }
        let link = CADisplayLink(target: LinkProxy(self), selector: #selector(LinkProxy.tick))
        link.add(to: .main, forMode: .common)
        displayLink = link
    }

    private func stopLink() {
        displayLink?.invalidate()
        displayLink = nil
    }

    fileprivate func tick() {
        let now = CACurrentMediaTime()
        let before = samples.count
        // Union of old trail bounds so faded pixels are erased.
        var rect = dirty
        for s in samples { rect = rect.union(CGRect(x: s.point.x, y: s.point.y, width: 0, height: 0)) }
        samples.removeAll { now - $0.time > fadeDuration }
        if rect.isNull { rect = bounds } else { rect = rect.insetBy(dx: -lineWidth * 4, dy: -lineWidth * 4) }
        setNeedsDisplay(rect)
        dirty = .null
        if samples.isEmpty && !penDown && before == 0 { stopLink() }
        if samples.isEmpty && !penDown { stopLink() }
    }

    override func draw(_ rect: CGRect) {
        guard let ctx = UIGraphicsGetCurrentContext(), samples.count > 0 else { return }
        let now = CACurrentMediaTime()
        ctx.setLineCap(.round)
        ctx.setLineJoin(.round)
        for i in 1..<max(samples.count, 1) {
            let b = samples[i]
            if b.breakBefore { continue }
            let a = samples[i - 1]
            let age = now - b.time
            let alpha = max(0, 1 - age / fadeDuration)
            guard alpha > 0 else { continue }
            ctx.move(to: a.point); ctx.addLine(to: b.point)
            ctx.setStrokeColor(color.withAlphaComponent(alpha * 0.28).cgColor)
            ctx.setLineWidth(lineWidth * 2.6)
            ctx.strokePath()
            ctx.move(to: a.point); ctx.addLine(to: b.point)
            ctx.setStrokeColor(color.withAlphaComponent(alpha).cgColor)
            ctx.setLineWidth(lineWidth)
            ctx.strokePath()
        }
        if let last = samples.last {
            let age = now - last.time
            let alpha = max(0, 1 - age / fadeDuration)
            if alpha > 0 {
                let r = lineWidth * 1.1
                ctx.setFillColor(color.withAlphaComponent(alpha).cgColor)
                ctx.fillEllipse(in: CGRect(x: last.point.x - r, y: last.point.y - r, width: r * 2, height: r * 2))
            }
        }
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil { stopLink() }
    }

    /// CADisplayLink retains its target; the proxy holds the view weakly so the view can deallocate.
    private final class LinkProxy: NSObject {
        weak var view: LaserOverlayView?
        init(_ view: LaserOverlayView) { self.view = view }
        @objc func tick() {
            guard let view else { return }
            view.tick()
        }
    }
}
