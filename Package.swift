// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "OpuuHardwareTransport",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "OpuuHardwareTransport",
            targets: ["HardwareTransportPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .target(
            name: "HardwareTransportPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm")
            ],
            path: "ios/Sources/HardwareTransportPlugin"),
        .testTarget(
            name: "HardwareTransportPluginTests",
            dependencies: ["HardwareTransportPlugin"],
            path: "ios/Tests/HardwareTransportPluginTests")
    ]
)