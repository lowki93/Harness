import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so the repository is tested without a network.
actor StravaNetworkServiceMock: StravaNetworkService {
    enum Call: Equatable {
        case status
        case connect(code: String, scope: String)
        case disconnect
    }

    private(set) var calls: [Call] = []
    private let statusResult: Result<StravaStatus, AuthError>
    private let connectResult: Result<Void, AuthError>
    private let disconnectResult: Result<Void, AuthError>

    init(
        statusResult: Result<StravaStatus, AuthError> = .success(.connected),
        connectResult: Result<Void, AuthError> = .success(()),
        disconnectResult: Result<Void, AuthError> = .success(())
    ) {
        self.statusResult = statusResult
        self.connectResult = connectResult
        self.disconnectResult = disconnectResult
    }

    func status() async throws(AuthError) -> StravaStatus {
        calls.append(.status)
        return try statusResult.get()
    }

    func connect(code: String, scope: String) async throws(AuthError) {
        calls.append(.connect(code: code, scope: scope))
        try connectResult.get()
    }

    func disconnect() async throws(AuthError) {
        calls.append(.disconnect)
        try disconnectResult.get()
    }
}
