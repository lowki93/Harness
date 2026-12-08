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

/// What the repositories hand to the screens that listen for links (D32).
enum LinkEvent<Kind: Sendable & Equatable>: Sendable, Equatable {
    /// A parsed link of this flow's kind.
    case link(Kind)
    /// A URL under `/code-link/` that did not parse (AC7); no code is filled in.
    case malformed
    /// Sent to the code screen on top when a link was not used, so it shows the notice (D31). Never kept.
    case unused
}

/// Keeps the latest event until a screen has read it and hands each new one to every listener: a listener that starts late
/// (cold launch from a link, a code screen pushed by it) first gets the kept event (D30, D32).
actor LinkSlot<Element: Sendable> {
    private var kept: Element?
    private var continuations: [UUID: AsyncStream<Element>.Continuation] = [:]

    func stream() -> AsyncStream<Element> {
        let (stream, continuation) = AsyncStream<Element>.makeStream()
        let id = UUID()
        continuations[id] = continuation
        continuation.onTermination = { [weak self] _ in
            Task { await self?.remove(id) }
        }
        if let kept { continuation.yield(kept) }
        return stream
    }

    /// Replaces the kept event, so only the latest one is replayed.
    func keep(_ element: Element) {
        kept = element
        publish(element)
    }

    /// Delivered to the listeners now, not kept.
    func publish(_ element: Element) {
        for continuation in continuations.values {
            continuation.yield(element)
        }
    }

    func discard() {
        kept = nil
    }

    private func remove(_ id: UUID) {
        continuations[id] = nil
    }
}

/// Owns the task that follows a flow's links, so it lives as long as the view model that holds it and not as long as a screen:
/// SwiftUI cancels a screen's `.task` when another screen is pushed on top of it, and links must still be routed then.
/// The task is cancelled when the owner is released.
@MainActor
final class LinkObserver {
    nonisolated(unsafe) private var task: Task<Void, Never>?

    /// Starts `body` once; later calls do nothing. `body` must hold its owner weakly, or the owner is never released.
    func start(_ body: @escaping @Sendable () async -> Void) {
        guard task == nil else { return }
        task = Task { await body() }
    }

    /// Returns once `body` has returned, that is once the streams it follows have ended. Lets a test await every applied event.
    func finished() async {
        await task?.value
    }

    deinit {
        task?.cancel()
    }
}
