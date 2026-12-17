import Foundation
@testable import Harness

/// Records the URLs it was asked to open and answers a fixed callback URL (`nil`: the Strava app, or a closed sheet).
/// With `holds`, `authorize` suspends after being recorded until `release()`, like a sheet that is still open.
actor StravaAuthorizationLauncherMock: StravaAuthorizationLauncher {
    private(set) var urls: [URL] = []
    private let callback: URL?
    private let holds: Bool
    /// Yields once when a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(callback: URL? = nil, holds: Bool = false) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.callback = callback
        self.holds = holds
    }

    func authorize(url: URL) async -> URL? {
        urls.append(url)
        if holds {
            await withCheckedContinuation { continuation in
                heldContinuation = continuation
                startedContinuation.yield()
            }
        }
        return callback
    }

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}
