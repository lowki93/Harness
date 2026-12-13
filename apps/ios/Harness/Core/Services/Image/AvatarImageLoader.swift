import UIKit

/// Loads a profile photo from its URL; `nil` when it cannot be read, so the caller falls back to the initials.
protocol AvatarImageLoader: Sendable {
    func image(at url: URL) async -> UIImage?
}

struct URLSessionAvatarImageLoader: AvatarImageLoader {
    func image(at url: URL) async -> UIImage? {
        guard let (data, _) = try? await URLSession.shared.data(from: url) else { return nil }
        return UIImage(data: data)
    }
}
