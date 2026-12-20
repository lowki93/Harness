import Foundation

/// The passkeys of the signed-in user, which the app reads to show whether two-factor is on.
protocol PasskeyRepository: Sendable {
    /// Whether two-factor is on, and with how many passkeys. A rejected session is ended like on any other call.
    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus
}

struct DefaultPasskeyRepository: PasskeyRepository {
    private let networkService: any PasskeyNetworkService
    private let storage: any SessionStorage
    /// The single owner of ending a rejected session and of its sign-out reason.
    private let userRepository: any UserRepository

    init(networkService: any PasskeyNetworkService, storage: any SessionStorage, userRepository: any UserRepository) {
        self.networkService = networkService
        self.storage = storage
        self.userRepository = userRepository
    }

    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.twoFactorStatus() }
    }
}

private extension DefaultPasskeyRepository {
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
