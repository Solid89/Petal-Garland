// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "PetalGarlandCore",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [
        .library(name: "PetalGarlandCore", targets: ["PetalGarlandCore"]),
        .executable(name: "levelgen", targets: ["levelgen"]),
    ],
    targets: [
        .target(
            name: "PetalGarlandCore",
            resources: [.copy("Resources/spring-cottage.json"), .copy("Resources/world-previews.json")]
        ),
        .executableTarget(name: "levelgen", dependencies: ["PetalGarlandCore"]),
        .testTarget(name: "PetalGarlandCoreTests", dependencies: ["PetalGarlandCore"]),
    ]
,
    swiftLanguageModes: [.v5]
)
