import Foundation
@testable import Harness

/// Records every upload and replays a fixed result. A held call suspends until `release()`, so the uploading state can be observed.
actor AvatarUploadServiceMock: AvatarUploadService {
    struct Upload: Equatable {
        let data: Data
        let url: URL
        let contentType: String
    }

    private(set) var uploads: [Upload] = []
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let results: [Result<Void, AuthError>]
    private let holds: Bool
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    /// Answers in order, the last result again and again.
    init(results: [Result<Void, AuthError>] = [.success(())], holds: Bool = false) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.results = results
        self.holds = holds
    }

    func upload(_ data: Data, to url: URL, contentType: String) async throws(AuthError) {
        uploads.append(Upload(data: data, url: url, contentType: contentType))
        if holds {
            await withCheckedContinuation { continuation in
                heldContinuation = continuation
                startedContinuation.yield()
            }
        }
        try results[min(uploads.count, results.count) - 1].get()
    }

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}
