import Foundation

/// Where to send the photo bytes, and the key to confirm once they are there.
struct AvatarUpload: Sendable, Equatable {
    let uploadURL: URL
    let key: String
}

/// Reports failures as `AuthError`; a rejected token means the session is over (D56).
protocol UserNetworkService: Sendable {
    func me() async throws(AuthError) -> User
    /// `200`: the full profile, from the same route as `me()`.
    func profile() async throws(AuthError) -> Profile
    /// `200`: the saved profile. `nil` clears a field; a held or reserved username is `.usernameTaken`.
    func updateProfile(username: Username?, fullName: FullName?) async throws(AuthError) -> Profile
    /// `200`: a presigned URL for a JPEG of `contentLength` bytes. Throttled uploads are `.tooManyAttempts`.
    func requestAvatarUpload(contentLength: Int) async throws(AuthError) -> AvatarUpload
    /// `200`: the profile with the new photo, once the bytes are in storage. Otherwise `.avatarNotUploaded`.
    func confirmAvatar(key: String) async throws(AuthError) -> Profile
    /// `200`: the current profile first, then one profile per change and a signal whenever the user's notifications change,
    /// until the stream ends (server close, lifetime or connection lost). Events it does not know are skipped.
    /// The stream fails with an `AuthError`: `.transport` when the connection drops, `.unexpected` on an event that does not decode.
    func profileEvents() async throws(AuthError) -> AsyncThrowingStream<ProfileStreamEvent, any Error>
    /// `204`, also when there is no photo.
    func removeAvatar() async throws(AuthError)
    /// `204`. A wrong current password is `.incorrectPassword`, never a `401`.
    func changePassword(currentPassword: String, newPassword: Password) async throws(AuthError)
    /// `204`: a code was emailed to the new address.
    func requestEmailChange(newEmail: Email, currentPassword: String) async throws(AuthError)
    /// `200`: the user with the new email.
    func confirmEmailChange(code: VerificationCode) async throws(AuthError) -> User
    /// `204`: a new code was emailed.
    func resendEmailChange() async throws(AuthError)
    /// `204`: the user is erased. A wrong current password is `.incorrectPassword`, never a `401`.
    func deleteUser(currentPassword: String) async throws(AuthError)
    /// `200`: the signed-in devices, this one first.
    func sessions() async throws(AuthError) -> [Device]
    /// `204`, also when the session is already gone.
    func logOutSession(id: String) async throws(AuthError)
    /// `204`: every session but this one is ended.
    func logOutOtherSessions() async throws(AuthError)
    /// `200`: how many passkeys the user has, so the app shows whether two-factor is on.
    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus
}

struct DefaultUserNetworkService: UserNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func me() async throws(AuthError) -> User {
        do {
            let data = try await apiClient.send(UserEndpoint.me)
            return try decoder.decode(UserAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }

    func profile() async throws(AuthError) -> Profile {
        try await profile(from: .me)
    }

    func updateProfile(username: Username?, fullName: FullName?) async throws(AuthError) -> Profile {
        try await profile(from: .updateProfile(username: username, fullName: fullName))
    }

    func profileEvents() async throws(AuthError) -> AsyncThrowingStream<ProfileStreamEvent, any Error> {
        let lines: AsyncThrowingStream<String, any Error>
        do {
            lines = try await apiClient.lines(for: UserEndpoint.events)
        } catch {
            throw AuthError(sessionError: error)
        }
        let decoder = decoder
        return AsyncThrowingStream { continuation in
            let task = Task {
                var parser = ServerSentEventParser()
                do {
                    for try await line in lines {
                        guard let event = parser.feed(line) else { continue }
                        switch event.name {
                        case "profile":
                            continuation.yield(.profile(try decoder.decode(ProfileAPIModel.self, from: Data(event.data.utf8)).toModel()))
                        case "notifications":
                            continuation.yield(.notificationsChanged)
                        default:
                            continue
                        }
                    }
                    continuation.finish()
                } catch let error as AuthError {
                    continuation.finish(throwing: error)
                } catch is URLError {
                    continuation.finish(throwing: AuthError.transport)
                } catch is CancellationError {
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: AuthError.unexpected)
                }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    func requestAvatarUpload(contentLength: Int) async throws(AuthError) -> AvatarUpload {
        do {
            let data = try await apiClient.send(UserEndpoint.requestAvatarUpload(contentType: "image/jpeg", contentLength: contentLength))
            return try decoder.decode(AvatarUploadAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }

    func confirmAvatar(key: String) async throws(AuthError) -> Profile {
        try await profile(from: .confirmAvatar(key: key))
    }

    func removeAvatar() async throws(AuthError) {
        try await send(.removeAvatar)
    }

    func changePassword(currentPassword: String, newPassword: Password) async throws(AuthError) {
        try await send(.changePassword(currentPassword: currentPassword, newPassword: newPassword))
    }

    func requestEmailChange(newEmail: Email, currentPassword: String) async throws(AuthError) {
        try await send(.requestEmailChange(newEmail: newEmail, currentPassword: currentPassword))
    }

    func confirmEmailChange(code: VerificationCode) async throws(AuthError) -> User {
        do {
            let data = try await apiClient.send(UserEndpoint.confirmEmailChange(code: code))
            return try decoder.decode(UserAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }

    func resendEmailChange() async throws(AuthError) {
        try await send(.resendEmailChange)
    }

    func deleteUser(currentPassword: String) async throws(AuthError) {
        try await send(.deleteUser(currentPassword: currentPassword))
    }

    func sessions() async throws(AuthError) -> [Device] {
        do {
            let data = try await apiClient.send(UserEndpoint.sessions)
            return try decoder.decode(SessionsResponseAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }

    func logOutSession(id: String) async throws(AuthError) {
        try await send(.logOutSession(id: id))
    }

    func logOutOtherSessions() async throws(AuthError) {
        try await send(.logOutOtherSessions)
    }

    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus {
        do {
            let data = try await apiClient.send(UserEndpoint.passkeys)
            return try decoder.decode(PasskeysResponseAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }
}

private extension DefaultUserNetworkService {
    func profile(from endpoint: UserEndpoint) async throws(AuthError) -> Profile {
        do {
            let data = try await apiClient.send(endpoint)
            return try decoder.decode(ProfileAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }

    func send(_ endpoint: UserEndpoint) async throws(AuthError) {
        do {
            _ = try await apiClient.send(endpoint)
        } catch {
            throw AuthError(sessionError: error)
        }
    }
}

private extension AuthError {
    /// Like the shared mapping, except any other 401 means the stored session is no longer valid.
    init(sessionError error: APIError) {
        self = switch error {
        case .httpStatus(401, "session_expired"): .sessionExpired
        case .httpStatus(401, _): .signedOut
        default: AuthError(error)
        }
    }
}
