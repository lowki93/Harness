import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
actor UserRepositoryMock: UserRepository {
    enum Call: Equatable {
        case refreshCurrentUser
        case consumeSignOutReason
        case sessionStates
        case profile
        case updateProfile(username: Username?, fullName: FullName?)
        case changePassword(currentPassword: String, newPassword: Password)
        case requestEmailChange(newEmail: Email, currentPassword: String)
        case pendingEmailChange
        case confirmEmailChange(code: VerificationCode)
        case resendEmailChange
        case cancelEmailChange
        case consumeChangeStatus
        case deleteUser(currentPassword: String)
        case devices
        case logOutDevice(id: String)
        case logOutOtherDevices
        case requestAvatarUpload(contentLength: Int)
        case confirmAvatar(key: String)
        case removeAvatar
    }

    private(set) var calls: [Call] = []
    private let states: AsyncStream<SessionState>
    private let statesContinuation: AsyncStream<SessionState>.Continuation
    private let refreshResult: Result<User, AuthError>
    private let signOutReason: SignOutReason?
    private let profileResult: Result<Profile, AuthError>
    private let updateProfileResult: Result<Profile, AuthError>
    private let changeResult: Result<Void, AuthError>
    private let avatarUploadResult: Result<AvatarUpload, AuthError>
    private let confirmAvatarResult: Result<Profile, AuthError>
    private let removeAvatarResult: Result<Void, AuthError>
    private let confirmResult: Result<Void, AuthError>?
    private let pendingEmail: String?
    /// Answers `devices()` in order, the last one again and again.
    private var devicesResults: [Result<[Device], AuthError>]
    private let changeStatus: ChangeStatus?
    /// Yields once each time a held change call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let holdsChanges: Bool
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    /// `changeResult` answers every account action, except confirm when `confirmResult` is set. With `holdsChanges`, an account action suspends until `release()`.
    init(
        refreshResult: Result<User, AuthError> = .success(User(email: "ada@example.com")),
        signOutReason: SignOutReason? = nil,
        profileResult: Result<Profile, AuthError> = .success(.fixture()),
        updateProfileResult: Result<Profile, AuthError> = .success(.fixture()),
        changeResult: Result<Void, AuthError> = .success(()),
        avatarUploadResult: Result<AvatarUpload, AuthError> = .success(AvatarUpload(uploadURL: URL(string: "https://r2.example.com/avatars/u1/a.jpg")!, key: "avatars/u1/a.jpg")),
        confirmAvatarResult: Result<Profile, AuthError> = .success(.fixture(avatarURL: URL(string: "https://cdn.example.com/avatars/u1/a.jpg"))),
        removeAvatarResult: Result<Void, AuthError> = .success(()),
        confirmResult: Result<Void, AuthError>? = nil,
        pendingEmail: String? = nil,
        changeStatus: ChangeStatus? = nil,
        devicesResults: [Result<[Device], AuthError>] = [.success([])],
        holdsChanges: Bool = false
    ) {
        (states, statesContinuation) = AsyncStream.makeStream()
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.refreshResult = refreshResult
        self.signOutReason = signOutReason
        self.profileResult = profileResult
        self.updateProfileResult = updateProfileResult
        self.changeResult = changeResult
        self.avatarUploadResult = avatarUploadResult
        self.confirmAvatarResult = confirmAvatarResult
        self.removeAvatarResult = removeAvatarResult
        self.confirmResult = confirmResult
        self.pendingEmail = pendingEmail
        self.devicesResults = devicesResults
        self.changeStatus = changeStatus
        self.holdsChanges = holdsChanges
    }

    func refreshCurrentUser() async throws(AuthError) -> User {
        calls.append(.refreshCurrentUser)
        return try refreshResult.get()
    }

    func sessionStates() async -> AsyncStream<SessionState> {
        calls.append(.sessionStates)
        return states
    }

    /// Publishes a state to the one subscriber.
    func emit(_ state: SessionState) {
        statesContinuation.yield(state)
    }

    /// Ends the published stream, so a subscriber's loop returns.
    func finishStates() {
        statesContinuation.finish()
    }

    func consumeSignOutReason() async -> SignOutReason? {
        calls.append(.consumeSignOutReason)
        return signOutReason
    }
}

extension UserRepositoryMock {
    func profile() async throws(AuthError) -> Profile {
        calls.append(.profile)
        return try profileResult.get()
    }

    func updateProfile(username: Username?, fullName: FullName?) async throws(AuthError) -> Profile {
        calls.append(.updateProfile(username: username, fullName: fullName))
        return try updateProfileResult.get()
    }

    func changePassword(currentPassword: String, newPassword: Password) async throws(AuthError) {
        calls.append(.changePassword(currentPassword: currentPassword, newPassword: newPassword))
        try await answerChange()
    }

    func requestEmailChange(newEmail: Email, currentPassword: String) async throws(AuthError) {
        calls.append(.requestEmailChange(newEmail: newEmail, currentPassword: currentPassword))
        try await answerChange()
    }

    func pendingEmailChange() async -> String? {
        calls.append(.pendingEmailChange)
        return pendingEmail
    }

    func confirmEmailChange(code: VerificationCode) async throws(AuthError) {
        calls.append(.confirmEmailChange(code: code))
        try await answerChange(confirmResult)
    }

    func resendEmailChange() async throws(AuthError) {
        calls.append(.resendEmailChange)
        try await answerChange()
    }

    func cancelEmailChange() async {
        calls.append(.cancelEmailChange)
    }

    func consumeChangeStatus() async -> ChangeStatus? {
        calls.append(.consumeChangeStatus)
        return changeStatus
    }

    func deleteUser(currentPassword: String) async throws(AuthError) {
        calls.append(.deleteUser(currentPassword: currentPassword))
        try await answerChange()
    }

    func devices() async throws(AuthError) -> [Device] {
        calls.append(.devices)
        let result = devicesResults.count > 1 ? devicesResults.removeFirst() : devicesResults[0]
        return try result.get()
    }

    func logOutDevice(id: String) async throws(AuthError) {
        calls.append(.logOutDevice(id: id))
        try await answerChange()
    }

    func logOutOtherDevices() async throws(AuthError) {
        calls.append(.logOutOtherDevices)
        try await answerChange()
    }

    func requestAvatarUpload(contentLength: Int) async throws(AuthError) -> AvatarUpload {
        calls.append(.requestAvatarUpload(contentLength: contentLength))
        return try avatarUploadResult.get()
    }

    func confirmAvatar(key: String) async throws(AuthError) -> Profile {
        calls.append(.confirmAvatar(key: key))
        return try confirmAvatarResult.get()
    }

    func removeAvatar() async throws(AuthError) {
        calls.append(.removeAvatar)
        try removeAvatarResult.get()
    }

    /// Resumes the held change call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

private extension UserRepositoryMock {
    func answerChange(_ override: Result<Void, AuthError>? = nil) async throws(AuthError) {
        if holdsChanges {
            await withCheckedContinuation { continuation in
                heldContinuation = continuation
                startedContinuation.yield()
            }
        }
        try (override ?? changeResult).get()
    }
}
