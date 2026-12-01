import Observation

/// Follows the session state that drives which flow is shown (D59), without any request for the first value (works offline).
@MainActor
@Observable
final class RootViewModel {
    /// `nil` until the first value.
    private(set) var state: SessionState?
    /// One per transition into signed in, kept so tests can wait for them.
    @ObservationIgnored private(set) var refreshTasks: [Task<Void, Never>] = []

    @ObservationIgnored private let repository: any UserRepository

    init(repository: any UserRepository) {
        self.repository = repository
    }

    /// Returns when the stream ends or the calling task is cancelled.
    func observe() async {
        for await next in await repository.sessionStates() {
            let wasSignedIn = if case .signedIn = state { true } else { false }
            state = next
            if case .signedIn = next, !wasSignedIn {
                refreshInBackground()
            }
        }
    }
}

private extension RootViewModel {
    /// Launch check (D16): an expired or rejected session is cleared by the repository, which publishes signed out;
    /// a transport error keeps the user signed in. The result needs no handling here.
    func refreshInBackground() {
        let repository = repository
        refreshTasks.append(Task { _ = try? await repository.refreshCurrentUser() })
    }
}
