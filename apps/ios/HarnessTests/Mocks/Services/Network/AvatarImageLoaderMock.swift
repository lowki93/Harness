import UIKit
@testable import Harness

/// Answers each URL with a fixed image (none for an unknown URL) and records what was asked.
actor AvatarImageLoaderMock: AvatarImageLoader {
    private(set) var requested: [URL] = []
    private let images: [URL: UIImage]

    init(images: [URL: UIImage] = [:]) {
        self.images = images
    }

    func image(at url: URL) async -> UIImage? {
        requested.append(url)
        return images[url]
    }
}
