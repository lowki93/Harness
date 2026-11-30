import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so the repository is tested without a network.
actor AuthNetworkServiceMock: AuthNetworkService {
    enum Call: Equatable {
        case signUp(email: String, password: String)
        case logIn(email: String, password: String)
        case logOut(token: String)
        case me(token: String)
    }

    private(set) var calls: [Call] = []
    private let sessionResult: Result<Session, any Error>
    private let logOutResult: Result<Void, any Error>
    private let meResult: Result<User, any Error>

    init(
        sessionResult: Result<Session, any Error> = .success(Session(token: "tok_abc123", email: "ada@example.com")),
        logOutResult: Result<Void, any Error> = .success(()),
        meResult: Result<User, any Error> = .success(User(email: "ada@example.com"))
    ) {
        self.sessionResult = sessionResult
        self.logOutResult = logOutResult
        self.meResult = meResult
    }

    func signUp(email: String, password: String) async throws -> Session {
        calls.append(.signUp(email: email, password: password))
        return try sessionResult.get()
    }

    func logIn(email: String, password: String) async throws -> Session {
        calls.append(.logIn(email: email, password: password))
        return try sessionResult.get()
    }

    func logOut(token: String) async throws {
        calls.append(.logOut(token: token))
        try logOutResult.get()
    }

    func me(token: String) async throws -> User {
        calls.append(.me(token: token))
        return try meResult.get()
    }
}
