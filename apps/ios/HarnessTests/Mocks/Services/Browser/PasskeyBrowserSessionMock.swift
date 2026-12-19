import Foundation
@testable import Harness

/// Replays a fixed result and records the URLs it was asked to open, so view models are tested without a browser sheet.
actor PasskeyBrowserSessionMock: PasskeyBrowserSession {
    private(set) var urls: [URL] = []
    private let result: Result<String, PasskeyBrowserError>

    init(result: Result<String, PasskeyBrowserError> = .success("hc_abc123")) {
        self.result = result
    }

    func authenticate(url: URL) async throws(PasskeyBrowserError) -> String {
        urls.append(url)
        return try result.get()
    }
}
