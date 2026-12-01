import Observation

/// Follows the session state that drives which flow is shown (D59), without any request for the first value (works offline).
@MainActor
@Observable
final class RootViewModel {
    /// `nil` until the first value.
    private(set) var state: SessionState?

    @ObservationIgnored private let repository: any UserRepository

    init(repository: any UserRepository) {
        self.repository = repository
    }

    /// Returns when the stream ends or the calling task is cancelled, once the launch check has finished too.
    func observe() async {
        var states = await repository.sessionStates().makeAsyncIterator()
        guard let first = await states.next() else { return }
        state = first
        // Only a session restored at launch is checked (D16): a log in or sign up has just been answered by the API.
        async let launchCheck: Void = refreshIfRestored(first)
        while let next = await states.next() {
            state = next
        }
        await launchCheck
    }
}

private extension RootViewModel {
    /// An expired or rejected session is cleared by the repository, which publishes signed out;
    /// a transport error keeps the user signed in. The result needs no handling here.
    func refreshIfRestored(_ first: SessionState) async {
        guard case .signedIn = first else { return }
        _ = try? await repository.refreshCurrentUser()
    }
}
