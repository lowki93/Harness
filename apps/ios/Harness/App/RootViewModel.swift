import Observation

/// Decides the first screen from the stored session, without any request (works offline).
@MainActor
@Observable
final class RootViewModel {
    private(set) var initialRoute: AppRoute?

    @ObservationIgnored private let repository: any UserRepository

    init(repository: any UserRepository) {
        self.repository = repository
    }

    func load() async {
        if await repository.currentUser() != nil {
            initialRoute = .signedIn(verifySession: true)
        } else {
            initialRoute = .logIn
        }
    }
}
