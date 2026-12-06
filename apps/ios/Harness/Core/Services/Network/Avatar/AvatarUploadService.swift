import Foundation

/// Sends the photo bytes straight to the presigned storage URL (D28).
protocol AvatarUploadService: Sendable {
    /// `PUT` with the exact `contentType` the URL was signed for, and no `Authorization`: the API token never goes to storage.
    func upload(_ data: Data, to url: URL, contentType: String) async throws(AuthError)
}

struct DefaultAvatarUploadService: AvatarUploadService {
    private let session: any HTTPSession

    /// The session is the shared `HTTPSession`, not the API client: this call is not an API call and carries no token.
    init(session: any HTTPSession) {
        self.session = session
    }

    func upload(_ data: Data, to url: URL, contentType: String) async throws(AuthError) {
        var request = URLRequest(url: url)
        request.httpMethod = HTTPMethod.put.rawValue
        request.httpBody = data
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        let response: URLResponse
        do {
            (_, response) = try await session.data(for: request)
        } catch is URLError {
            throw .transport
        } catch is CancellationError {
            throw .transport
        } catch {
            throw .unexpected
        }
        guard let httpResponse = response as? HTTPURLResponse, (200..<300).contains(httpResponse.statusCode) else {
            throw .unexpected
        }
    }
}
