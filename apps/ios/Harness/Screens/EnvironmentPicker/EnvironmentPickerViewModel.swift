#if DEBUG
import Observation

/// Debug-only picker of the API environment, opened by shaking the device (D5, D9).
@MainActor
@Observable
final class EnvironmentPickerViewModel {
    let environments = APIEnvironment.allCases

    /// `nil` until `load()` ran.
    private(set) var active: APIEnvironment?

    @ObservationIgnored private let repository: any EnvironmentRepository

    init(repository: any EnvironmentRepository) {
        self.repository = repository
    }

    func load() async {
        active = await repository.current()
    }

    /// The repository clears the session when the environment changes; the signed-out state shows log in.
    func select(_ environment: APIEnvironment) async {
        await repository.select(environment)
        active = await repository.current()
    }
}
#endif
