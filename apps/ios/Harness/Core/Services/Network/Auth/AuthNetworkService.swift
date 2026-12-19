import Foundation

/// Calls the auth endpoints and reports failures as `AuthError`: the repository never sees `APIError` (D56).
protocol AuthNetworkService: Sendable {
    /// `201`: the user exists unverified and a code was emailed.
    func signUp(email: Email, password: Password) async throws(AuthError) -> PendingVerification
    /// `200` is a session, `202` is a code to enter first (D30).
    func logIn(email: Email, password: String) async throws(AuthError) -> LogInResult
    func logOut() async throws(AuthError)
    /// A stale token answers `401`, reported as `.signedOut` (D25).
    func verify(token: String, code: VerificationCode) async throws(AuthError) -> Session
    /// A stale token answers `401`, reported as `.signedOut` (D25).
    func resendVerification(token: String) async throws(AuthError)
    /// `202` for every valid email, known or not: the reset token to confirm with. A throttled address answers `429`.
    func requestPasswordReset(email: Email) async throws(AuthError) -> String
    /// `200` is a new session, `204` a changed password with no session (a user with two-factor, D10);
    /// a wrong or unknown token answers `incorrect_code`, an expired or burnt code `code_expired`.
    func confirmPasswordReset(token: String, code: VerificationCode, newPassword: Password) async throws(AuthError) -> PasswordResetResult
    /// `204`: a code was emailed to the user of the second-factor step. A throttled step answers `429`.
    func sendSecondFactorEmailCode(token: String) async throws(AuthError)
    /// `200` is a session; a wrong code is `incorrect_code`, an expired step or too many wrong codes `code_expired`.
    func verifySecondFactorEmailCode(token: String, code: VerificationCode) async throws(AuthError) -> Session
    /// `200` is a session for the app; a wrong, used or expired code is `code_expired`.
    func exchangeHandoff(token: String, handoffCode: String) async throws(AuthError) -> Session
    /// Asks whether the step is still alive (`passkey/options`, the body is ignored): an expired step answers `code_expired`.
    /// A live step only gets a new stored challenge, which the web page fetches again on its next attempt.
    func checkSecondFactor(token: String) async throws(AuthError)
}

struct DefaultAuthNetworkService: AuthNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func signUp(email: Email, password: Password) async throws(AuthError) -> PendingVerification {
        do {
            let data = try await apiClient.send(AuthEndpoint.signUp(email: email, password: password))
            return try decoder.decode(VerificationRequiredAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(error)
        } catch {
            throw .unexpected
        }
    }

    func logIn(email: Email, password: String) async throws(AuthError) -> LogInResult {
        do {
            let response = try await apiClient.response(for: AuthEndpoint.logIn(email: email, password: password))
            if response.statusCode == 202 {
                if let second = try? decoder.decode(SecondFactorRequiredAPIModel.self, from: response.data) {
                    return .secondFactorRequired(try second.toModel())
                }
                return .verificationRequired(try decoder.decode(VerificationRequiredAPIModel.self, from: response.data).toModel())
            }
            return .session(try decoder.decode(SessionAPIModel.self, from: response.data).toModel())
        } catch let error as APIError {
            throw AuthError(error)
        } catch {
            throw .unexpected
        }
    }

    func logOut() async throws(AuthError) {
        do {
            _ = try await apiClient.send(AuthEndpoint.logOut)
        } catch {
            throw AuthError(error)
        }
    }

    func verify(token: String, code: VerificationCode) async throws(AuthError) -> Session {
        do {
            let data = try await apiClient.send(AuthEndpoint.verify(token: token, code: code))
            return try decoder.decode(SessionAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw verificationError(error)
        } catch {
            throw .unexpected
        }
    }

    func resendVerification(token: String) async throws(AuthError) {
        do {
            _ = try await apiClient.send(AuthEndpoint.resendVerification(token: token))
        } catch {
            throw verificationError(error)
        }
    }

    func requestPasswordReset(email: Email) async throws(AuthError) -> String {
        do {
            let data = try await apiClient.send(AuthEndpoint.requestPasswordReset(email: email))
            return try decoder.decode(PasswordResetAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(error)
        } catch {
            throw .unexpected
        }
    }

    func confirmPasswordReset(token: String, code: VerificationCode, newPassword: Password) async throws(AuthError) -> PasswordResetResult {
        do {
            let response = try await apiClient.response(for: AuthEndpoint.confirmPasswordReset(token: token, code: code, newPassword: newPassword))
            if response.statusCode == 204 { return .passwordChanged }
            return .session(try decoder.decode(SessionAPIModel.self, from: response.data).toModel())
        } catch let error as APIError {
            throw AuthError(error)
        } catch {
            throw .unexpected
        }
    }

    func sendSecondFactorEmailCode(token: String) async throws(AuthError) {
        do {
            _ = try await apiClient.send(AuthEndpoint.sendSecondFactorEmailCode(token: token))
        } catch {
            throw AuthError(error)
        }
    }

    func verifySecondFactorEmailCode(token: String, code: VerificationCode) async throws(AuthError) -> Session {
        try await session(from: .verifySecondFactorEmailCode(token: token, code: code))
    }

    func exchangeHandoff(token: String, handoffCode: String) async throws(AuthError) -> Session {
        try await session(from: .handoff(token: token, handoffCode: handoffCode))
    }

    func checkSecondFactor(token: String) async throws(AuthError) {
        do {
            _ = try await apiClient.send(AuthEndpoint.passkeyOptions(token: token))
        } catch {
            throw AuthError(error)
        }
    }
}

private extension DefaultAuthNetworkService {
    func session(from endpoint: AuthEndpoint) async throws(AuthError) -> Session {
        do {
            let data = try await apiClient.send(endpoint)
            return try decoder.decode(SessionAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(error)
        } catch {
            throw .unexpected
        }
    }

    /// On verify and resend a `401` means the token is stale, not that credentials are wrong: back to Log in (D25).
    func verificationError(_ error: APIError) -> AuthError {
        if case .httpStatus(401, _) = error { return .signedOut }
        return AuthError(error)
    }
}
