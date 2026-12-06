import Foundation
import Testing
@testable import Harness

struct AvatarUploadServiceTests {
    static let url = URL(string: "https://r2.example.com/avatars/u1/abc.jpg?X-Amz-Signature=sig")!
    static let bytes = Data([0xFF, 0xD8, 0xFF, 0xD9])

    @Test func givenBytes_whenUpload_thenPutsThemToTheUrlWithExactContentTypeAndNoAuthorization() async throws {
        let session = HTTPSessionMock(statusCode: 200, url: Self.url)
        let sut = DefaultAvatarUploadService(session: session)

        try await sut.upload(Self.bytes, to: Self.url, contentType: "image/jpeg")

        let requests = await session.requests
        #expect(requests.count == 1)
        #expect(requests.first?.url == Self.url)
        #expect(requests.first?.httpMethod == "PUT")
        #expect(requests.first?.httpBody == Self.bytes)
        #expect(requests.first?.value(forHTTPHeaderField: "Content-Type") == "image/jpeg")
        #expect(requests.first?.value(forHTTPHeaderField: "Authorization") == nil)
    }

    @Test(arguments: [403, 500])
    func givenStorageRejects_whenUpload_thenThrowsUnexpected(status: Int) async {
        let sut = DefaultAvatarUploadService(session: HTTPSessionMock(statusCode: status, url: Self.url))

        await #expect(throws: AuthError.unexpected) {
            try await sut.upload(Self.bytes, to: Self.url, contentType: "image/jpeg")
        }
    }

    @Test func givenNoConnection_whenUpload_thenThrowsTransport() async {
        let sut = DefaultAvatarUploadService(session: HTTPSessionMock(result: .failure(URLError(.notConnectedToInternet))))

        await #expect(throws: AuthError.transport) {
            try await sut.upload(Self.bytes, to: Self.url, contentType: "image/jpeg")
        }
    }

    @Test func givenNonHTTPResponse_whenUpload_thenThrowsUnexpected() async {
        let response = URLResponse(url: Self.url, mimeType: nil, expectedContentLength: 0, textEncodingName: nil)
        let sut = DefaultAvatarUploadService(session: HTTPSessionMock(result: .success((Data(), response))))

        await #expect(throws: AuthError.unexpected) {
            try await sut.upload(Self.bytes, to: Self.url, contentType: "image/jpeg")
        }
    }
}
