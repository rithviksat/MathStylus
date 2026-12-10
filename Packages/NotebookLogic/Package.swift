// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "NotebookLogic",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [
        .library(name: "NotebookLogic", targets: ["NotebookLogic"])
    ],
    targets: [
        .target(name: "NotebookLogic"),
        .testTarget(name: "NotebookLogicTests", dependencies: ["NotebookLogic"])
    ]
)
