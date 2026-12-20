import Foundation

/// The devices signed in to the account of the signed-in user.
protocol SessionRepository: Sendable {
    /// The signed-in devices, this one first. A rejected session is ended like on any other call.
    func devices() async throws(AuthError) -> [Device]
    /// Ends another device's session; success also when it is already gone.
    func logOutDevice(id: String) async throws(AuthError)
    /// Ends every session but this one, which stays signed in.
    func logOutOtherDevices() async throws(AuthError)
}

struct DefaultSessionRepository: SessionRepository {
    private let networkService: any SessionNetworkService
    private let storage: any SessionStorage
    /// The single owner of ending a rejected session and of its sign-out reason.
    private let userRepository: any UserRepository

    init(networkService: any SessionNetworkService, storage: any SessionStorage, userRepository: any UserRepository) {
        self.networkService = networkService
        self.storage = storage
        self.userRepository = userRepository
    }

    func devices() async throws(AuthError) -> [Device] {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.sessions() }
    }

    func logOutDevice(id: String) async throws(AuthError) {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.logOutSession(id: id) }
    }

    func logOutOtherDevices() async throws(AuthError) {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.logOutOtherSessions() }
    }
}

private extension DefaultSessionRepository {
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
