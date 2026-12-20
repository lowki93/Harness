import Foundation
@testable import Harness

/// Replays a fixed result and records the calls, so view models are tested without a repository.
actor PasskeyRepositoryMock: PasskeyRepository {
    enum Call: Equatable {
        case twoFactorStatus
    }

    private(set) var calls: [Call] = []
    private let twoFactorResult: Result<TwoFactorStatus, AuthError>

    init(twoFactorResult: Result<TwoFactorStatus, AuthError> = .success(TwoFactorStatus(passkeyCount: 0))) {
        self.twoFactorResult = twoFactorResult
    }

    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus {
        calls.append(.twoFactorStatus)
        return try twoFactorResult.get()
    }
}
