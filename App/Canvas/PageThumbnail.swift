import SwiftUI
import PencilKit

enum ThumbnailRenderer {
    private static let cache: NSCache<NSString, UIImage> = {
        let c = NSCache<NSString, UIImage>()
        c.countLimit = 120
        c.totalCostLimit = 24 * 1024 * 1024
        return c
    }()

    /// Handwriting-only image (transparent background) for a page, rendered off the main thread and cached.
    static func inkImage(pageID: UUID, revision: Date, drawingData: Data?, pageSize: CGSize, width: CGFloat) async -> UIImage? {
        guard let drawingData, !drawingData.isEmpty else { return nil }
        let key = "\(pageID.uuidString)-\(revision.timeIntervalSince1970)-\(Int(width))" as NSString
        if let hit = cache.object(forKey: key) { return hit }
        let image: UIImage? = await Task.detached(priority: .utility) {
            guard let drawing = try? PKDrawing(data: drawingData) else { return nil }
            let scale = (width * 2) / max(pageSize.width, 1)
            var result: UIImage?
            UITraitCollection(userInterfaceStyle: .light).performAsCurrent {
                result = drawing.image(from: CGRect(origin: .zero, size: pageSize), scale: scale)
            }
            return result
        }.value
        if let image { cache.setObject(image, forKey: key, cost: Int(image.size.width * image.size.height * image.scale * image.scale * 4)) }
        return image
    }
}

/// Paper + the real handwriting, used for page thumbnails.
struct PageThumbnail: View {
    let page: Page
    var width: CGFloat = 54
    @State private var ink: UIImage?

    var body: some View {
        PageBackgroundView(page: page, showsBorder: false)
            .overlay {
                if let ink { Image(uiImage: ink).resizable().aspectRatio(contentMode: .fit) }
            }
            .task(id: page.modifiedAt) {
                ink = await ThumbnailRenderer.inkImage(
                    pageID: page.id, revision: page.modifiedAt, drawingData: page.drawingData,
                    pageSize: CGSize(width: page.pageWidth, height: page.pageHeight), width: width
                )
            }
    }
}
