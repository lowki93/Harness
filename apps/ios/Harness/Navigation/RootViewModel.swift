import Observation

/// Decides the first screen from the stored session, without any request (works offline).
@MainActor
@Observable
final class RootViewModel {
    private(set) var initialRoute: AppRoute?

    @ObservationIgnored private let repository: any AuthRepository

    init(repository: any AuthRepository) {
        self.repository = repository
    }

    func load() async {
        if let user = await repository.storedUser() {
            initialRoute = .signedIn(email: user.email, verifySession: true)
        } else {
            initialRoute = .logIn(notice: nil)
        }
    }
}
