import SwiftUI
import UIKit

/// The Settings tab icon: the profile photo in a circle, or the initials, with a ring in `accent` when the tab is selected
/// and `textMuted` otherwise (D27). The tab bar draws icons as templates unless they are images, so the avatar is rendered
/// to a `UIImage` kept as an original, and rebuilt whenever the photo, the initials or the selection change (D28).
struct TabAvatarImage: View {
    let initials: String
    let url: URL?
    let isSelected: Bool
    @State private var photo: UIImage?
    @Environment(\.displayScale) private var displayScale

    var body: some View {
        Image(uiImage: rendered)
            .renderingMode(.original)
            .task(id: url) { photo = await Self.loadPhoto(from: url) }
    }
}

private extension TabAvatarImage {
    /// A photo that is not loaded yet, or fails to load, shows the initials, like `Avatar`.
    var rendered: UIImage {
        let renderer = ImageRenderer(content: content)
        renderer.scale = displayScale
        let image = renderer.uiImage ?? UIImage()
        return image.withRenderingMode(.alwaysOriginal)
    }

    var content: some View {
        let ring: Color = isSelected ? .accent : .textMuted
        return Group {
            if let photo {
                Image(uiImage: photo)
                    .resizable()
                    .scaledToFill()
            } else {
                Text(initials)
                    .font(.label.weight(.semibold))
                    .minimumScaleFactor(Opacity.md.value)
                    .foregroundStyle(ring)
                    .frame(width: .xs, height: .xs)
                    .background(.field)
            }
        }
        .frame(width: .xs, height: .xs)
        .clipShape(Circle())
        .overlay(Circle().strokeBorder(ring, lineWidth: .sm))
    }

    static func loadPhoto(from url: URL?) async -> UIImage? {
        guard let url, let (data, _) = try? await URLSession.shared.data(from: url) else { return nil }
        return UIImage(data: data)
    }
}
