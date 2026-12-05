import Foundation

/// The active API environment and the switch between environments (D9).
protocol EnvironmentRepository: Sendable {
    func current() async -> APIEnvironment
    /// Picking the current environment does nothing. Another one clears the stored session first, as its token is not valid there,
    /// then becomes current: the signed-out state shows log in. Does nothing in release builds.
    func select(_ environment: APIEnvironment) async
    /// The current environment first, then every change; each call is its own subscription.
    func states() async -> AsyncStream<APIEnvironment>
}

actor DefaultEnvironmentRepository: EnvironmentRepository {
    private let environmentStorage: any EnvironmentStorage
    private let sessionStorage: any SessionStorage
    private var subscribers: [UUID: AsyncStream<APIEnvironment>.Continuation] = [:]

    init(environmentStorage: any EnvironmentStorage, sessionStorage: any SessionStorage) {
        self.environmentStorage = environmentStorage
        self.sessionStorage = sessionStorage
    }

    func current() async -> APIEnvironment {
        await environmentStorage.load()
    }

    func select(_ environment: APIEnvironment) async {
        #if DEBUG
        guard environment != (await environmentStorage.load()) else { return }
        await sessionStorage.clear()
        await environmentStorage.save(environment)
        publish(environment)
        #endif
    }

    func states() async -> AsyncStream<APIEnvironment> {
        let initial = await environmentStorage.load()
        let (stream, continuation) = AsyncStream.makeStream(of: APIEnvironment.self)
        continuation.yield(initial)
        subscribers[UUID()] = continuation
        return stream
    }

    deinit {
        for continuation in subscribers.values { continuation.finish() }
    }
}

private extension DefaultEnvironmentRepository {
    /// Drops a subscription whose stream ended (cancelled or released).
    func publish(_ environment: APIEnvironment) {
        for (id, continuation) in subscribers {
            if case .terminated = continuation.yield(environment) { subscribers[id] = nil }
        }
    }
}
