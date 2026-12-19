import AuthenticationServices
import UIKit

/// Why the browser sheet ended without a handoff code.
enum PasskeyBrowserError: Error, Equatable, Sendable {
    /// The user closed the sheet.
    case cancelled
    /// The sheet could not start, or ended on a URL that carries no code.
    case failed
}

/// Opens the web passkey page in a system browser sheet and waits for the app callback (D26).
/// Behind a protocol so view models are tested without a sheet.
protocol PasskeyBrowserSession: Sendable {
    /// Returns the handoff code of the `harness://second-factor?code=…` callback. Never logs or keeps the URL or the code.
    func authenticate(url: URL) async throws(PasskeyBrowserError) -> String
}

/// The callback the web page navigates to once the passkey succeeded (D26).
enum HandoffCallback {
    /// Caught by the sheet itself, so the app declares no URL type for it.
    static let scheme = "harness"
    private static let host = "second-factor"

    static func code(in url: URL) -> String? {
        guard url.scheme == scheme, url.host() == host,
              let code = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "code" })?.value,
              !code.isEmpty
        else { return nil }
        return code
    }
}

/// `ASWebAuthenticationSession` on the `harness` callback scheme.
@MainActor
final class WebAuthenticationPasskeyBrowserSession: NSObject, PasskeyBrowserSession {
    /// Kept while the sheet is shown.
    private var session: ASWebAuthenticationSession?

    func authenticate(url: URL) async throws(PasskeyBrowserError) -> String {
        let result: Result<String, PasskeyBrowserError> = await withCheckedContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callback: .customScheme(HandoffCallback.scheme)) { callbackURL, error in
                if let code = callbackURL.flatMap(HandoffCallback.code(in:)) {
                    continuation.resume(returning: .success(code))
                } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    continuation.resume(returning: .failure(.cancelled))
                } else {
                    continuation.resume(returning: .failure(.failed))
                }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                self.session = nil
                continuation.resume(returning: .failure(.failed))
            }
        }
        session = nil
        return try result.get()
    }
}

extension WebAuthenticationPasskeyBrowserSession: ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }
}
