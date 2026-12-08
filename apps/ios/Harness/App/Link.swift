import Foundation
import URLRouting

/// An incoming universal link, typed like the routes: only `Link` travels once the URL is parsed (D26).
enum Link: Sendable, Equatable {
    case auth(AuthLink)
    case app(AppLink)
}

extension Link {
    /// `/code-link/<verify|reset|email-change>#<6 digits>`: the code sits in the fragment, so it never reaches the server (D13, D19).
    /// Anything else, a code that is not exactly six digits included, does not match.
    static var router: some ParserPrinter<URLRequestData, Link> {
        Route(CodeLinkConversion()) {
            Path {
                "code-link"
                CodeLinkFlow.parser()
            }
            Fragment(CodeConversion())
        }
    }
}

private enum CodeLinkFlow: String, CaseIterable {
    case verify
    case reset
    case emailChange = "email-change"
}

private struct CodeLinkConversion: Conversion {
    func apply(_ input: (CodeLinkFlow, VerificationCode)) -> Link {
        switch input.0 {
        case .verify: .auth(.verifyEmail(input.1))
        case .reset: .auth(.resetPassword(input.1))
        case .emailChange: .app(.confirmEmail(input.1))
        }
    }

    func unapply(_ output: Link) -> (CodeLinkFlow, VerificationCode) {
        switch output {
        case .auth(.verifyEmail(let code)): (.verify, code)
        case .auth(.resetPassword(let code)): (.reset, code)
        case .app(.confirmEmail(let code)): (.emailChange, code)
        }
    }
}

private struct CodeConversion: Conversion {
    struct NotACode: Error {}

    func apply(_ input: Substring) throws -> VerificationCode {
        guard let code = VerificationCode(String(input)) else { throw NotACode() }
        return code
    }

    func unapply(_ output: VerificationCode) -> Substring {
        Substring(output.rawValue)
    }
}

/// Hands each published link to every subscriber that is listening now; nothing is replayed to a late one,
/// so a link only reaches a code screen that is on screen (D26).
actor LinkBroadcast<Element: Sendable> {
    private var continuations: [UUID: AsyncStream<Element>.Continuation] = [:]

    func stream() -> AsyncStream<Element> {
        let (stream, continuation) = AsyncStream<Element>.makeStream()
        let id = UUID()
        continuations[id] = continuation
        continuation.onTermination = { [weak self] _ in
            Task { await self?.remove(id) }
        }
        return stream
    }

    func publish(_ element: Element) {
        for continuation in continuations.values {
            continuation.yield(element)
        }
    }

    private func remove(_ id: UUID) {
        continuations[id] = nil
    }
}
