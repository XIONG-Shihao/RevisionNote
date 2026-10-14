// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "NoteNative", platforms: [.macOS(.v13)], products: [.library(name: "NoteNative", type: .static, targets: ["NoteNative"])], targets: [.target(name: "NoteNative"), .testTarget(name: "NoteNativeTests", dependencies: ["NoteNative"])])
