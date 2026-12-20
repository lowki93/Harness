import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
/// `devicesResults` answer `devices()` in order, the last one again and again.
actor SessionRepositoryMock: SessionRepository {
    enum Call: Equatable {
        case devices
        case logOutDevice(id: String)
        case logOutOtherDevices
    }

    private(set) var calls: [Call] = []
    private var devicesResults: [Result<[Device], AuthError>]
    private let changeResult: Result<Void, AuthError>

    /// `changeResult` answers the two actions that return nothing.
    init(
        devicesResults: [Result<[Device], AuthError>] = [.success([])],
        changeResult: Result<Void, AuthError> = .success(())
    ) {
        self.devicesResults = devicesResults
        self.changeResult = changeResult
    }

    func devices() async throws(AuthError) -> [Device] {
        calls.append(.devices)
        let result = devicesResults.count > 1 ? devicesResults.removeFirst() : devicesResults[0]
        return try result.get()
    }

    func logOutDevice(id: String) async throws(AuthError) {
        calls.append(.logOutDevice(id: id))
        try changeResult.get()
    }

    func logOutOtherDevices() async throws(AuthError) {
        calls.append(.logOutOtherDevices)
        try changeResult.get()
    }
}
