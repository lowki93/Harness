import Foundation

/// The signed-in User's Strava connection. A rejected session is ended like on any other call (D16).
protocol StravaRepository: Sendable {
    func status() async throws(AuthError) -> StravaStatus
    /// Saves the connection from what Strava returned.
    func connect(code: String, scope: String) async throws(AuthError)
    func disconnect() async throws(AuthError)
}

struct DefaultStravaRepository: StravaRepository {
    private let networkService: any StravaNetworkService
    private let storage: any SessionStorage
    /// The single owner of ending a rejected session and of its sign-out reason.
    private let userRepository: any UserRepository

    init(networkService: any StravaNetworkService, storage: any SessionStorage, userRepository: any UserRepository) {
        self.networkService = networkService
        self.storage = storage
        self.userRepository = userRepository
    }

    func status() async throws(AuthError) -> StravaStatus {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.status() }
    }

    func connect(code: String, scope: String) async throws(AuthError) {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.connect(code: code, scope: scope) }
    }

    func disconnect() async throws(AuthError) {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.disconnect() }
    }
}

private extension DefaultStravaRepository {
    /// A rejected session is ended by the user repository, as on any other call, unless it changed since the call started.
    func endingSessionOnRejection<Result>(
        _ operation: () async throws(AuthError) -> Result
    ) async throws(AuthError) -> Result {
        let startedAt = await storage.generation()
        do {
            return try await operation()
        } catch {
            await userRepository.endRejectedSession(startedAt: startedAt, error: error)
            throw error
        }
    }
}
