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
        case twoFactorStatus
        case uploadAvatar(jpeg: Data)
        case removeAvatar
        case profileStates
        case followProfileEvents
        case refreshProfileUnlessLive
        case open(AppLink)
        case openMalformedLink
        case incomingLinks
        case discardLink
        case reportUnusedLink
        case endRejectedSession(startedAt: Int, error: AuthError)
    }

    private(set) var calls: [Call] = []
    private let states: AsyncStream<SessionState>
    private let statesContinuation: AsyncStream<SessionState>.Continuation
    private let refreshResult: Result<User, AuthError>
    private let signOutReason: SignOutReason?
    private let profileResult: Result<Profile, AuthError>
    private let updateProfileResult: Result<Profile, AuthError>
    private let changeResult: Result<Void, AuthError>
    /// Answers `uploadAvatar` in order, the last one again and again.
    private var uploadAvatarResults: [Result<Profile, AuthError>]
    private let removeAvatarResult: Result<Void, AuthError>
    private let confirmResult: Result<Void, AuthError>?
    private let pendingEmail: String?
    /// Answers `devices()` in order, the last one again and again.
    private var devicesResults: [Result<[Device], AuthError>]
    private let twoFactorResult: Result<TwoFactorStatus, AuthError>
    private let changeStatus: ChangeStatus?
    private let links: AsyncStream<LinkEvent<AppLink>>
    private let linksContinuation: AsyncStream<LinkEvent<AppLink>>.Continuation
    /// Yields once each time a held change call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let holdsChanges: Bool
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?
    private let profiles: AsyncStream<Profile?>
    private let profilesContinuation: AsyncStream<Profile?>.Continuation
    private let refreshProfileResult: Result<Void, AuthError>
    /// Answers `followProfileEvents()` in order; once they are used up a call stays connected until its task is cancelled.
    private var followResults: [Result<Void, AuthError>]
    /// Yields once each time `followProfileEvents()` is called.
    nonisolated let followStarted: AsyncStream<Void>
    private let followStartedContinuation: AsyncStream<Void>.Continuation
    /// The callback of the latest `followProfileEvents` call, as the stream owner gave it.
    private var notificationsChangedHandler: (@MainActor @Sendable () -> Void)?

    /// `changeResult` answers every account action, except confirm when `confirmResult` is set. With `holdsChanges`, an account action suspends until `release()`.
    init(
        refreshResult: Result<User, AuthError> = .success(User(email: "ada@example.com")),
        signOutReason: SignOutReason? = nil,
        profileResult: Result<Profile, AuthError> = .success(.fixture()),
        updateProfileResult: Result<Profile, AuthError> = .success(.fixture()),
        changeResult: Result<Void, AuthError> = .success(()),
        uploadAvatarResults: [Result<Profile, AuthError>] = [.success(.fixture(avatarURL: URL(string: "https://cdn.example.com/avatars/u1/a.jpg")))],
        removeAvatarResult: Result<Void, AuthError> = .success(()),
        confirmResult: Result<Void, AuthError>? = nil,
        pendingEmail: String? = nil,
        changeStatus: ChangeStatus? = nil,
        devicesResults: [Result<[Device], AuthError>] = [.success([])],
        twoFactorResult: Result<TwoFactorStatus, AuthError> = .success(TwoFactorStatus(passkeyCount: 0)),
        holdsChanges: Bool = false,
        refreshProfileResult: Result<Void, AuthError> = .success(()),
        followResults: [Result<Void, AuthError>] = []
    ) {
        (links, linksContinuation) = AsyncStream.makeStream()
        (states, statesContinuation) = AsyncStream.makeStream()
        (profiles, profilesContinuation) = AsyncStream.makeStream()
        (followStarted, followStartedContinuation) = AsyncStream.makeStream()
        self.refreshProfileResult = refreshProfileResult
        self.followResults = followResults
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.refreshResult = refreshResult
        self.signOutReason = signOutReason
        self.profileResult = profileResult
        self.updateProfileResult = updateProfileResult
        self.changeResult = changeResult
        self.uploadAvatarResults = uploadAvatarResults
        self.removeAvatarResult = removeAvatarResult
        self.confirmResult = confirmResult
        self.pendingEmail = pendingEmail
        self.devicesResults = devicesResults
        self.twoFactorResult = twoFactorResult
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

    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus {
        calls.append(.twoFactorStatus)
        return try twoFactorResult.get()
    }

    func uploadAvatar(jpeg: Data) async throws(AuthError) -> Profile {
        calls.append(.uploadAvatar(jpeg: jpeg))
        await holdIfNeeded()
        let result = uploadAvatarResults.count > 1 ? uploadAvatarResults.removeFirst() : uploadAvatarResults[0]
        return try result.get()
    }

    func removeAvatar() async throws(AuthError) {
        calls.append(.removeAvatar)
        try removeAvatarResult.get()
    }

    func profileStates() async -> AsyncStream<Profile?> {
        calls.append(.profileStates)
        return profiles
    }

    /// Publishes a store value to the one subscriber.
    func emitProfile(_ profile: Profile?) {
        profilesContinuation.yield(profile)
    }

    /// Ends the published store stream, so a subscriber's loop returns once it has applied every value.
    func finishProfiles() {
        profilesContinuation.finish()
    }

    func followProfileEvents(onNotificationsChanged: @escaping @MainActor @Sendable () -> Void) async throws(AuthError) {
        calls.append(.followProfileEvents)
        notificationsChangedHandler = onNotificationsChanged
        followStartedContinuation.yield()
        guard !followResults.isEmpty else {
            try? await Task.sleep(for: .seconds(3600))
            return
        }
        try followResults.removeFirst().get()
    }

    /// Plays a notifications signal on the stream followed last.
    func signalNotificationsChanged() async {
        await notificationsChangedHandler?()
    }

    /// How many times `followProfileEvents()` was called.
    var followCallCount: Int {
        calls.filter { $0 == .followProfileEvents }.count
    }

    func refreshProfileUnlessLive() async throws(AuthError) {
        calls.append(.refreshProfileUnlessLive)
        try refreshProfileResult.get()
    }

    func open(_ link: AppLink) async {
        calls.append(.open(link))
    }

    func openMalformedLink() async {
        calls.append(.openMalformedLink)
    }

    /// A stream made at init: a link emitted before the subscriber starts waits in it, like the repository's kept link.
    func incomingLinks() async -> AsyncStream<LinkEvent<AppLink>> {
        calls.append(.incomingLinks)
        return links
    }

    func discardLink() async {
        calls.append(.discardLink)
    }

    func endRejectedSession(startedAt: Int, error: AuthError) async {
        calls.append(.endRejectedSession(startedAt: startedAt, error: error))
    }

    func reportUnusedLink() async {
        calls.append(.reportUnusedLink)
    }

    func emitLink(_ link: AppLink) {
        linksContinuation.yield(.link(link))
    }

    func emit(_ event: LinkEvent<AppLink>) {
        linksContinuation.yield(event)
    }

    /// Ends the published stream, so a subscriber's loop returns once it has applied every link.
    func finishLinks() {
        linksContinuation.finish()
    }

    /// Resumes the held change call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

private extension UserRepositoryMock {
    func holdIfNeeded() async {
        if holdsChanges {
            await withCheckedContinuation { continuation in
                heldContinuation = continuation
                startedContinuation.yield()
            }
        }
    }

    func answerChange(_ override: Result<Void, AuthError>? = nil) async throws(AuthError) {
        await holdIfNeeded()
        try (override ?? changeResult).get()
    }
}
