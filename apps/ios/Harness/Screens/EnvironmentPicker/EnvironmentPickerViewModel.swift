#if DEBUG
import Observation

/// Debug-only picker of the API environment, opened by shaking the device (D5, D9).
@MainActor
@Observable
final class EnvironmentPickerViewModel {
    let environments = APIEnvironment.allCases

    var active: APIEnvironment { store.current }

    @ObservationIgnored private let store: EnvironmentStore
    @ObservationIgnored private let storage: any SessionStorage

    init(store: EnvironmentStore, storage: any SessionStorage) {
        self.store = store
        self.storage = storage
    }

    /// Picking the active environment does nothing. Another one clears the stored session, as its token is not valid there,
    /// then becomes active: the signed-out state shows log in and the composition root rebuilds the API dependencies.
    func select(_ environment: APIEnvironment) async {
        guard environment != store.current else { return }
        await storage.clear()
        store.select(environment)
    }
}
#endif
