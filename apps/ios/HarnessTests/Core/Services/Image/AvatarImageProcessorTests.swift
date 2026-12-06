import ImageIO
import Testing
import UIKit
@testable import Harness

struct AvatarImageProcessorTests {
    let sut = DefaultAvatarImageProcessor()

    @Test func givenLargeLandscapePng_whenJpegData_thenLongestSideIs1024AndRatioKept() async throws {
        let output = try await sut.jpegData(from: Self.png(width: 3000, height: 2000))

        let info = try Self.info(of: output)
        #expect(info.type == "public.jpeg")
        #expect(info.width == 1024)
        #expect(abs(info.height - 683) <= 1)
    }

    @Test func givenLargePortraitPng_whenJpegData_thenLongestSideIs1024() async throws {
        let output = try await sut.jpegData(from: Self.png(width: 1500, height: 3000))

        let info = try Self.info(of: output)
        #expect(info.height == 1024)
        #expect(abs(info.width - 512) <= 1)
    }

    @Test func givenSmallPng_whenJpegData_thenIsNotUpscaled() async throws {
        let output = try await sut.jpegData(from: Self.png(width: 300, height: 200))

        let info = try Self.info(of: output)
        #expect(info.width == 300)
        #expect(info.height == 200)
    }

    @Test func givenHeic_whenJpegData_thenReturnsResizedJpeg() async throws {
        let heic = try #require(Self.image(width: 2400, height: 1600).heicData())

        let output = try await sut.jpegData(from: heic)

        let info = try Self.info(of: output)
        #expect(info.type == "public.jpeg")
        #expect(info.width == 1024)
    }

    @Test func givenImage_whenJpegData_thenIsCompressedBelowFullQuality() async throws {
        let image = Self.image(width: 600, height: 400)
        let fullQuality = try #require(image.jpegData(compressionQuality: 1.0))

        let output = try await sut.jpegData(from: #require(image.pngData()))

        #expect(output.count < fullQuality.count)
    }

    @Test func givenNotAnImage_whenJpegData_thenThrowsUnreadable() async {
        await #expect(throws: AvatarImageError.unreadable) {
            _ = try await sut.jpegData(from: Data("not an image".utf8))
        }
    }
}

private extension AvatarImageProcessorTests {
    static func image(width: Int, height: Int) -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format)
        return renderer.image { context in
            let colors = [UIColor.systemTeal.cgColor, UIColor.systemIndigo.cgColor] as CFArray
            let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 1])!
            context.cgContext.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: width, y: height), options: [])
        }
    }

    static func png(width: Int, height: Int) throws -> Data {
        try #require(image(width: width, height: height).pngData())
    }

    static func info(of data: Data) throws -> (type: String, width: Int, height: Int) {
        let source = try #require(CGImageSourceCreateWithData(data as CFData, nil))
        let type = try #require(CGImageSourceGetType(source)) as String
        let properties = try #require(CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any])
        let width = try #require(properties[kCGImagePropertyPixelWidth] as? Int)
        let height = try #require(properties[kCGImagePropertyPixelHeight] as? Int)
        return (type, width, height)
    }
}
