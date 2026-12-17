import AuthenticationServices
import UIKit

/// The OS hand-off of Strava's authorization, behind one seam so the view model is tested without it (D29).
protocol StravaAuthorizationLauncher: Sendable {
    /// Opens `url`, the mobile authorization with its `state`. Returns the callback URL when the answer comes back in-process
    /// (the sheet); `nil` when it comes through `.onOpenURL` (the Strava app) or when the User closed the sheet (D8).
    func authorize(url: URL) async -> URL?
}

/// The Strava app when it is installed, else Strava's page in an `ASWebAuthenticationSession` with the `harness` callback scheme (D27).
struct DefaultStravaAuthorizationLauncher: StravaAuthorizationLauncher {
    func authorize(url: URL) async -> URL? {
        await openInStravaApp(url) ? nil : await openInSheet(url)
    }

    /// The Strava app's own address for the same authorization: `strava://oauth/mobile/authorize` in place of Strava's mobile page,
    /// same query. `nil` for any other URL.
    static func stravaAppURL(for url: URL) -> URL? {
        let page = "https://www.strava.com/oauth/mobile/authorize"
        let address = url.absoluteString
        guard address.hasPrefix(page) else { return nil }
        return URL(string: "strava://oauth/mobile/authorize" + address.dropFirst(page.count))
    }
}

private extension DefaultStravaAuthorizationLauncher {
    /// Whether the Strava app was opened: `canOpenURL` needs `strava` in `LSApplicationQueriesSchemes`.
    @MainActor
    func openInStravaApp(_ url: URL) async -> Bool {
        guard let appURL = Self.stravaAppURL(for: url), UIApplication.shared.canOpenURL(appURL) else { return false }
        return await UIApplication.shared.open(appURL)
    }

    @MainActor
    func openInSheet(_ url: URL) async -> URL? {
        await StravaWebSession().run(url)
    }
}

/// Holds one `ASWebAuthenticationSession` until it ends, and presents it over the key window.
@MainActor
private final class StravaWebSession: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?

    /// The callback URL, or `nil` when the User closed the sheet or it could not start: nothing is shown either way.
    func run(_ url: URL) async -> URL? {
        await withCheckedContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callback: .customScheme("harness")) { [weak self] callbackURL, _ in
                continuation.resume(returning: callbackURL)
                Task { @MainActor in self?.session = nil }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                self.session = nil
                continuation.resume(returning: nil)
            }
        }
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap(\.windows)
                .first(where: \.isKeyWindow) ?? ASPresentationAnchor()
        }
    }
}
