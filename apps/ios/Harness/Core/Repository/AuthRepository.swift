import Foundation

/// The auth actions. Log in and verify save the session; sign up never does, it asks for a code first (D12, D26).
/// The signed-in user is read from `UserRepository`.
protocol AuthRepository: Sendable {
    /// `.verificationRequired` keeps the pending verification in memory; no session is saved.
    @discardableResult
    func signUp(email: Email, password: Password) async throws(AuthError) -> AuthOutcome
    /// `.signedIn` saved the session; `.verificationRequired` keeps the pending verification in memory.
    @discardableResult
    func logIn(email: Email, password: String) async throws(AuthError) -> AuthOutcome
    /// Always clears the local session, even when the API call fails.
    func logOut() async
    /// The email the pending code was sent to; nil when there is none (never signed up, or the app was relaunched).
    func pendingEmail() async -> String?
    /// Saves the session on the right code, so the root swaps to signed in.
    /// `.signedOut` when there is no pending verification or its token is stale: the pending verification is dropped (D25).
    func verify(code: VerificationCode) async throws(AuthError)
    /// Same `.signedOut` rule as `verify`.
    func resendVerification() async throws(AuthError)
}

final class DefaultAuthRepository: AuthRepository {
    private let networkService: any AuthNetworkService
    private let storage: any SessionStorage
    private let pending = PendingVerificationStore()

    init(networkService: any AuthNetworkService, storage: any SessionStorage) {
        self.networkService = networkService
        self.storage = storage
    }

    @discardableResult
    func signUp(email: Email, password: Password) async throws(AuthError) -> AuthOutcome {
        let verification = try await networkService.signUp(email: email, password: password)
        await pending.set(verification)
        return .verificationRequired(email: verification.email)
    }

    @discardableResult
    func logIn(email: Email, password: String) async throws(AuthError) -> AuthOutcome {
        let startedAt = await storage.generation()
        let result = try await networkService.logIn(email: email, password: password)
        switch result {
        case .session(let session):
            try await save(session, ifGenerationIs: startedAt)
            await pending.set(nil)
            return .signedIn
        case .verificationRequired(let verification):
            await pending.set(verification)
            return .verificationRequired(email: verification.email)
        }
    }

    func logOut() async {
        // The client adds the token, so the API is called before the local session goes (D48).
        // Whatever the outcome, even an unreadable store, the local session is cleared.
        if (try? await storage.load()) != nil {
            try? await networkService.logOut()
        }
        await storage.clear()
    }

    func pendingEmail() async -> String? {
        await pending.current?.email
    }

    func verify(code: VerificationCode) async throws(AuthError) {
        let verification = try await requirePending()
        let startedAt = await storage.generation()
        do {
            let session = try await networkService.verify(token: verification.token, code: code)
            try await save(session, ifGenerationIs: startedAt)
            await pending.set(nil)
        } catch {
            await dropPendingIfStale(error)
            throw error
        }
    }

    func resendVerification() async throws(AuthError) {
        let verification = try await requirePending()
        do {
            try await networkService.resendVerification(token: verification.token)
        } catch {
            await dropPendingIfStale(error)
            throw error
        }
    }
}

private extension DefaultAuthRepository {
    /// The generation is read before the request, so a log out or another session saved while it is in flight makes its response stale:
    /// a stale response is dropped and never signs anyone in (D16).
    func save(_ session: Session, ifGenerationIs generation: Int) async throws(AuthError) {
        do {
            _ = try await storage.save(session, ifGenerationIs: generation)
        } catch {
            throw .unexpected
        }
    }

    func requirePending() async throws(AuthError) -> PendingVerification {
        guard let verification = await pending.current else { throw .signedOut }
        return verification
    }

    /// A `401` means the token was replaced by a later sign-up or log in, or the user is verified: nothing to retry (D25).
    func dropPendingIfStale(_ error: AuthError) async {
        if error == .signedOut { await pending.set(nil) }
    }
}

/// The pending verification, in memory only: nothing is written to disk, so a relaunch starts without it (D26).
private actor PendingVerificationStore {
    private(set) var current: PendingVerification?

    func set(_ verification: PendingVerification?) {
        current = verification
    }
}
