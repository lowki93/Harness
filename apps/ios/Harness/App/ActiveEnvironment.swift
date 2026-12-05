import Observation

/// App-level state of the active API environment. The root view takes its identity from it, so a change rebuilds every screen on the new API.
/// `nil` until the repository answered: nothing is shown or requested before that.
@MainActor
@Observable
final class ActiveEnvironment {
    private(set) var current: APIEnvironment?

    func update(_ environment: APIEnvironment) {
        current = environment
    }

    /// Follows the repository until the task is cancelled.
    func observe(_ repository: any EnvironmentRepository) async {
        for await environment in await repository.states() {
            current = environment
        }
    }
}
