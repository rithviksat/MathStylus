import UIKit
import PencilKit
import NotebookLogic

extension UIColor {
    convenience init(hex: String) {
        let c = HexColor.parse(hex) ?? (0.5, 0.5, 0.5)
        self.init(red: c.r, green: c.g, blue: c.b, alpha: 1)
    }

    var relativeLuminance: CGFloat {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        getRed(&r, green: &g, blue: &b, alpha: &a)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
}

/// Everything the canvas needs to draw a page's paper. Value type so SwiftUI can diff it cheaply.
struct PageAppearance: Equatable {
    var templateRaw: String
    var backgroundHex: String
    var gridHex: String
    var spacing: Double
    var pageWidth: Double
    var pageHeight: Double
    var margins: Insets

    init(_ page: Page) {
        templateRaw = page.templateRaw
        backgroundHex = page.backgroundHex
        gridHex = page.gridHex
        spacing = page.spacing
        pageWidth = page.pageWidth
        pageHeight = page.pageHeight
        margins = page.margins
    }
}

struct PageSpec: Equatable {
    let id: UUID
    let appearance: PageAppearance
}

/// Draws the paper in PAGE UNITS (the view's bounds are pageWidth x pageHeight; a parent transform scales it).
final class PaperBackgroundView: UIView {
    var appearance: PageAppearance? { didSet { setNeedsDisplay() } }

    override init(frame: CGRect) {
        super.init(frame: frame)
        isOpaque = true
        isUserInteractionEnabled = false
    }
    required init?(coder: NSCoder) { fatalError("not used") }

    override func draw(_ rect: CGRect) {
        guard let a = appearance, let ctx = UIGraphicsGetCurrentContext() else { return }
        ctx.setFillColor(UIColor(hex: a.backgroundHex).cgColor)
        ctx.fill(rect)
        let geometry = TemplateGeometry.make(
            kind: PageTemplateKind(rawValue: a.templateRaw) ?? .lined,
            width: a.pageWidth, height: a.pageHeight, spacing: a.spacing, margins: a.margins
        )
        let grid = UIColor(hex: a.gridHex)
        ctx.setLineCap(.butt)
        for seg in geometry.segments {
            let major = seg.weight == .major
            ctx.setStrokeColor(grid.withAlphaComponent(major ? 1 : 0.8).cgColor)
            ctx.setLineWidth(major ? 0.9 : 0.5)
            ctx.move(to: CGPoint(x: seg.x1, y: seg.y1))
            ctx.addLine(to: CGPoint(x: seg.x2, y: seg.y2))
            ctx.strokePath()
        }
        ctx.setFillColor(grid.cgColor)
        for dot in geometry.dots {
            ctx.fillEllipse(in: CGRect(x: dot.x - 1.1, y: dot.y - 1.1, width: 2.2, height: 2.2))
        }
    }
}

/// One page: paper + PencilKit canvas, both in page units. Only a handful exist at a time.
final class PageCanvasView: UIView, PKCanvasViewDelegate {
    let pageID: UUID
    let paper = PaperBackgroundView()
    let canvas = PKCanvasView()
    private(set) var appearance: PageAppearance

    var onDrawingChanged: ((UUID, PKDrawing) -> Void)?
    var onBeganUsingTool: ((PageCanvasView) -> Void)?

    init(spec: PageSpec, drawing: PKDrawing?, policy: PKCanvasViewDrawingPolicy) {
        self.pageID = spec.id
        self.appearance = spec.appearance
        super.init(frame: CGRect(x: 0, y: 0, width: spec.appearance.pageWidth, height: spec.appearance.pageHeight))
        clipsToBounds = true
        backgroundColor = .clear

        paper.appearance = spec.appearance
        addSubview(paper)

        canvas.backgroundColor = .clear
        canvas.isOpaque = false
        canvas.drawingPolicy = policy
        canvas.isScrollEnabled = false
        canvas.bounces = false
        canvas.showsVerticalScrollIndicator = false
        canvas.showsHorizontalScrollIndicator = false
        if let drawing { canvas.drawing = drawing }
        canvas.delegate = self
        addSubview(canvas)
        applyAppearance(spec.appearance)
    }
    required init?(coder: NSCoder) { fatalError("not used") }

    func applyAppearance(_ new: PageAppearance) {
        appearance = new
        paper.appearance = new
        // PencilKit flips ink colors in dark mode; keep ink faithful to the paper instead.
        let darkPaper = UIColor(hex: new.backgroundHex).relativeLuminance < 0.35
        canvas.overrideUserInterfaceStyle = darkPaper ? .dark : .light
        setNeedsLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        paper.frame = bounds
        canvas.frame = bounds
        canvas.contentSize = bounds.size
    }

    /// Keeps ink and paper crisp when the page is scaled up on screen or zoomed. Capped for the 4 GB device.
    func setRasterScale(_ factor: CGFloat) {
        let clamped = min(max(factor, 1), 3.5)
        guard abs(paper.contentScaleFactor - clamped) > 0.05 else { return }
        paper.contentScaleFactor = clamped
        paper.setNeedsDisplay()
        canvas.contentScaleFactor = clamped
        canvas.subviews.forEach { $0.contentScaleFactor = clamped }
    }

    // MARK: PKCanvasViewDelegate

    func canvasViewDrawingDidChange(_ canvasView: PKCanvasView) {
        onDrawingChanged?(pageID, canvasView.drawing)
    }

    func canvasViewDidBeginUsingTool(_ canvasView: PKCanvasView) {
        onBeganUsingTool?(self)
    }
}
