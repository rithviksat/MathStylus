import SwiftUI
import NotebookLogic

/// Renders a page's paper (color + template lines/dots) scaled to fit its container.
/// Pure drawing from `TemplateGeometry`, so thumbnails and the main page always match.
struct PageBackgroundView: View {
    let page: Page
    var showsBorder: Bool = true

    var body: some View {
        let kind = page.template
        let width = page.pageWidth, height = page.pageHeight
        let geometry = TemplateGeometry.make(kind: kind, width: width, height: height, spacing: page.spacing, margins: page.margins)
        let grid = Color(hex: page.gridHex)

        Canvas { ctx, size in
            let scale = size.width / width
            for seg in geometry.segments {
                var path = Path()
                path.move(to: CGPoint(x: seg.x1 * scale, y: seg.y1 * scale))
                path.addLine(to: CGPoint(x: seg.x2 * scale, y: seg.y2 * scale))
                let lineWidth = (seg.weight == .major ? 1.1 : 0.6) * max(scale, 0.35)
                ctx.stroke(path, with: .color(grid.opacity(seg.weight == .major ? 1 : 0.8)), lineWidth: lineWidth)
            }
            let radius = max(0.7, 1.4 * scale)
            for dot in geometry.dots {
                let rect = CGRect(x: dot.x * scale - radius, y: dot.y * scale - radius, width: radius * 2, height: radius * 2)
                ctx.fill(Path(ellipseIn: rect), with: .color(grid))
            }
        }
        .aspectRatio(width / height, contentMode: .fit)
        .background(Color(hex: page.backgroundHex))
        .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
        .overlay {
            if showsBorder {
                RoundedRectangle(cornerRadius: 4, style: .continuous).stroke(Color.primary.opacity(0.12), lineWidth: 0.5)
            }
        }
        .shadow(color: .black.opacity(0.12), radius: 6, y: 2)
    }
}
