import Foundation
@testable import Harness

/// Replays a fixed `me` result and records the calls, so the repository is tested without a network.
/// A held call suspends until `release()`, so a late result can be simulated deterministically.
actor UserNetworkServiceMock: UserNetworkService {
    enum Call: Equatable {
        case me
        case profile
        case profileEvents
        case updateProfile(username: Username?, fullName: FullName?)
        case changePassword(currentPassword: String, newPassword: Password)
        case requestEmailChange(newEmail: Email, currentPassword: String)
        case confirmEmailChange(code: VerificationCode)
        case resendEmailChange
        case deleteUser(currentPassword: String)
        case sessions
        case logOutSession(id: String)
        case logOutOtherSessions
        case twoFactorStatus
        case requestAvatarUpload(contentLength: Int)
        case confirmAvatar(key: String)
        case removeAvatar
    }

    private(set) var calls: [Call] = []
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let meResult: Result<User, AuthError>
    private let profileResult: Result<Profile, AuthError>
    private let changeResult: Result<Void, AuthError>
    private let confirmResult: Result<User, AuthError>
    private let sessionsResult: Result<[Device], AuthError>
    private let twoFactorResult: Result<TwoFactorStatus, AuthError>
    private let avatarUploadResult: Result<AvatarUpload, AuthError>
    private let holds: Bool
    private let eventsError: AuthError?
    private let events: AsyncThrowingStream<ProfileStreamEvent, any Error>
    private let eventsContinuation: AsyncThrowingStream<ProfileStreamEvent, any Error>.Continuation
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    /// `changeResult` answers the three calls that return nothing; `confirmResult` the one that returns the user.
    init(
        meResult: Result<User, AuthError> = .success(User(email: "ada@example.com")),
        profileResult: Result<Profile, AuthError> = .success(.fixture()),
        changeResult: Result<Void, AuthError> = .success(()),
        confirmResult: Result<User, AuthError> = .success(User(email: "new@example.com")),
        sessionsResult: Result<[Device], AuthError> = .success([]),
        twoFactorResult: Result<TwoFactorStatus, AuthError> = .success(TwoFactorStatus(passkeyCount: 0)),
        avatarUploadResult: Result<AvatarUpload, AuthError> = .success(AvatarUpload(uploadURL: URL(string: "https://r2.example.com/avatars/u1/a.jpg")!, key: "avatars/u1/a.jpg")),
        holds: Bool = false,
        eventsError: AuthError? = nil
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        (events, eventsContinuation) = AsyncThrowingStream.makeStream()
        self.eventsError = eventsError
        self.meResult = meResult
        self.profileResult = profileResult
        self.changeResult = changeResult
        self.confirmResult = confirmResult
        self.sessionsResult = sessionsResult
        self.twoFactorResult = twoFactorResult
        self.avatarUploadResult = avatarUploadResult
        self.holds = holds
    }

    func me() async throws(AuthError) -> User {
        calls.append(.me)
        if holds { await hold() }
        return try meResult.get()
    }

    func profile() async throws(AuthError) -> Profile {
        calls.append(.profile)
        if holds { await hold() }
        return try profileResult.get()
    }

    /// One stream for the whole mock: `emit` feeds it, `finishEvents` ends it. `eventsError` fails the call itself.
    func profileEvents() async throws(AuthError) -> AsyncThrowingStream<ProfileStreamEvent, any Error> {
        calls.append(.profileEvents)
        if let eventsError { throw eventsError }
        return events
    }

    /// Sends a profile event down the stream.
    func emit(_ profile: Profile) {
        eventsContinuation.yield(.profile(profile))
    }

    /// Sends a notifications signal down the stream.
    func emitNotificationsChanged() {
        eventsContinuation.yield(.notificationsChanged)
    }

    /// Ends the stream, as a server close would, or fails it like a lost connection.
    func finishEvents(throwing error: AuthError? = nil) {
        eventsContinuation.finish(throwing: error)
    }

    func updateProfile(username: Username?, fullName: FullName?) async throws(AuthError) -> Profile {
        calls.append(.updateProfile(username: username, fullName: fullName))
        if holds { await hold() }
        return try profileResult.get()
    }

    func changePassword(currentPassword: String, newPassword: Password) async throws(AuthError) {
        calls.append(.changePassword(currentPassword: currentPassword, newPassword: newPassword))
        if holds { await hold() }
        try changeResult.get()
    }

    func requestEmailChange(newEmail: Email, currentPassword: String) async throws(AuthError) {
        calls.append(.requestEmailChange(newEmail: newEmail, currentPassword: currentPassword))
        try changeResult.get()
    }

    func confirmEmailChange(code: VerificationCode) async throws(AuthError) -> User {
        calls.append(.confirmEmailChange(code: code))
        return try confirmResult.get()
    }

    func resendEmailChange() async throws(AuthError) {
        calls.append(.resendEmailChange)
        try changeResult.get()
    }

    func deleteUser(currentPassword: String) async throws(AuthError) {
        calls.append(.deleteUser(currentPassword: currentPassword))
        if holds { await hold() }
        try changeResult.get()
    }

    func sessions() async throws(AuthError) -> [Device] {
        calls.append(.sessions)
        return try sessionsResult.get()
    }

    func logOutSession(id: String) async throws(AuthError) {
        calls.append(.logOutSession(id: id))
        try changeResult.get()
    }

    func logOutOtherSessions() async throws(AuthError) {
        calls.append(.logOutOtherSessions)
        try changeResult.get()
    }

    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus {
        calls.append(.twoFactorStatus)
        return try twoFactorResult.get()
    }

    func requestAvatarUpload(contentLength: Int) async throws(AuthError) -> AvatarUpload {
        calls.append(.requestAvatarUpload(contentLength: contentLength))
        return try avatarUploadResult.get()
    }

    func confirmAvatar(key: String) async throws(AuthError) -> Profile {
        calls.append(.confirmAvatar(key: key))
        return try profileResult.get()
    }

    func removeAvatar() async throws(AuthError) {
        calls.append(.removeAvatar)
        try changeResult.get()
    }

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

private extension UserNetworkServiceMock {
    func hold() async {
        await withCheckedContinuation { continuation in
            heldContinuation = continuation
            startedContinuation.yield()
        }
    }
}
