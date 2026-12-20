// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "StudyCore",
    platforms: [.macOS(.v13), .iOS(.v17)],
    targets: [
        .target(name: "StudyCore", resources: [.process("InterviewBank.json")]),
        .testTarget(name: "StudyCoreTests", dependencies: ["StudyCore"])
    ]
)
