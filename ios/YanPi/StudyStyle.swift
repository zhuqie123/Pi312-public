import SwiftUI

// Match the desktop and mobile web palettes, including in system sheets.
extension Color {
    private static func adaptive(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(uiColor: UIColor { traits in
            let rgb = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat(rgb >> 16) / 255,
                           green: CGFloat((rgb >> 8) & 255) / 255,
                           blue: CGFloat(rgb & 255) / 255, alpha: 1)
        })
    }

    static let paper = adaptive(0xf6f8fb, 0x131a26)
    static let studyInk = adaptive(0x2b3c50, 0xeef4fc)
    static let studyBlue = adaptive(0x4b74a6, 0x8ab4e8)
    static let studyLink = adaptive(0x375b88, 0xa8caf4)
    static let studyOnBlue = adaptive(0xffffff, 0x101c2d)
    static let studyPanel = adaptive(0xffffff, 0x1a2436)
    static let studyHero = adaptive(0xedf5fc, 0x1d3048)
    static let studySky = adaptive(0xd0e4fa, 0x263957)
    static let studyMist = adaptive(0xd0ece2, 0x213f43)
}

struct StudyBackground: View {
    var body: some View {
        ZStack {
            Color.paper
            RadialGradient(colors: [.studySky.opacity(0.65), .clear],
                           center: .topLeading, startRadius: 0, endRadius: 380)
            RadialGradient(colors: [.studyMist.opacity(0.5), .clear],
                           center: .bottomTrailing, startRadius: 0, endRadius: 280)
        }.ignoresSafeArea()
    }
}

extension View {
    func studyPanel(radius: CGFloat = 16) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius)
        return self.background(Color.studyPanel, in: shape)
            .overlay { shape.strokeBorder(Color.studyBlue.opacity(0.18)).allowsHitTesting(false) }
    }

    func studyForm() -> some View {
        scrollContentBackground(.hidden).background(StudyBackground())
    }

    func studyNavigation(_ title: String) -> some View {
        navigationTitle(title).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    HStack(spacing: 6) {
                        Image("BookMark").resizable().scaledToFit().frame(width: 26, height: 26)
                            .foregroundStyle(Color.studyBlue).accessibilityHidden(true)
                        Text("研pi").font(.headline).foregroundStyle(Color.studyInk)
                    }
                    .accessibilityElement(children: .combine).accessibilityLabel("研pi · \(title)")
                }
            }
    }
}

struct StudyHero: View {
    let symbol: String
    let eyebrow: String
    let title: String
    let detail: String?
    let action: String
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 20)
        VStack(alignment: .leading, spacing: 12) {
            Label(eyebrow, systemImage: symbol)
                .font(.subheadline.weight(.medium)).foregroundStyle(Color.studyLink)
            Text(title).font(.title2.bold()).lineLimit(3)
            if let detail {
                Text(detail).font(.subheadline).lineLimit(2)
            }
            Spacer(minLength: 0)
            HStack(spacing: 6) {
                Text(action)
                Image(systemName: "arrow.right")
            }
            .font(.subheadline.weight(.semibold))
            .padding(.horizontal, 18).frame(minHeight: 44)
            .foregroundStyle(Color.studyOnBlue)
            .background(Color.studyBlue, in: Capsule())
            .shadow(color: Color.studyBlue.opacity(0.22), radius: 6, y: 3)
        }
        .multilineTextAlignment(.leading).foregroundStyle(Color.studyInk)
        .frame(maxWidth: .infinity, minHeight: 146, alignment: .leading)
        .padding(.trailing, typeSize.isAccessibilitySize ? 0 : 80).padding(20)
        .background {
            GeometryReader { bounds in
                Color.studyHero.overlay {
                    Image("Summit").resizable().scaledToFill()
                        .frame(width: bounds.size.width, height: bounds.size.height, alignment: .trailing)
                        .clipped()
                        .opacity(typeSize.isAccessibilitySize ? 0.14 : (colorScheme == .dark ? 0.48 : 1))
                        .mask(LinearGradient(stops: [.init(color: .clear, location: 0.38),
                                                     .init(color: .black, location: 0.86)],
                                             startPoint: .leading, endPoint: .trailing))
                }
            }
        }
        .clipShape(shape)
        .overlay { shape.strokeBorder(Color.studyBlue.opacity(0.18)).allowsHitTesting(false) }
    }
}
