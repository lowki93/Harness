import Foundation
import ImageIO
import UniformTypeIdentifiers

enum AvatarImageError: Error, Equatable {
    /// The bytes are not an image the system can decode, or the result could not be encoded.
    case unreadable
}

/// Turns any picked photo (HEIC, PNG, JPEG, WebP...) into the JPEG sent to the API (D26).
protocol AvatarImageProcessor: Sendable {
    func jpegData(from data: Data) async throws(AvatarImageError) -> Data
}

/// Longest side at most 1024 px (never upscaled), orientation applied, JPEG at quality 0.8.
struct DefaultAvatarImageProcessor: AvatarImageProcessor {
    static let maximumPixelSize = 1024
    static let quality = 0.8

    /// `@concurrent`: decoding and encoding are CPU work that must stay off the main actor.
    @concurrent
    func jpegData(from data: Data) async throws(AvatarImageError) -> Data {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, Self.thumbnailOptions(for: source)) else {
            throw .unreadable
        }
        let output = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(output, UTType.jpeg.identifier as CFString, 1, nil) else {
            throw .unreadable
        }
        CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: Self.quality] as CFDictionary)
        guard CGImageDestinationFinalize(destination) else { throw .unreadable }
        return output as Data
    }
}

private extension DefaultAvatarImageProcessor {
    /// `kCGImageSourceThumbnailMaxPixelSize` can scale up, so the limit is the smaller of 1024 and the image's own longest side.
    static func thumbnailOptions(for source: CGImageSource) -> CFDictionary {
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        let width = properties?[kCGImagePropertyPixelWidth] as? Int ?? maximumPixelSize
        let height = properties?[kCGImagePropertyPixelHeight] as? Int ?? maximumPixelSize
        return [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: min(max(width, height), maximumPixelSize),
        ] as CFDictionary
    }
}
