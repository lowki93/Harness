import Foundation

/// The signed-in user, checked against the API, and the session state that carries it (D57, D59).
protocol UserRepository: Sendable {
    /// Checks the stored session against the API and returns the user.
    /// An expired or rejected session is cleared; a transport error keeps it.
    func refreshCurrentUser() async throws(AuthError) -> User
    /// Why the last refresh ended the session, once: the next call returns `nil` (D58).
    func consumeSignOutReason() async -> SignOutReason?
    /// The session state first, then every change: signed in on save, signed out on clear (D59).
    func sessionStates() async -> AsyncStream<SessionState>

    /// The full profile, for the Signed-in card and the Profile form. A rejected session is ended like on refresh.
    func profile() async throws(AuthError) -> Profile
    /// Saves both fields at once; `nil` clears one. The email of the session is unchanged.
    func updateProfile(username: Username?, fullName: FullName?) async throws(AuthError) -> Profile

    /// Presigns, sends the JPEG straight to storage with no token, then confirms it (D13, D28).
    /// The profile that comes back carries the new photo; any failure leaves the old one.
    func uploadAvatar(jpeg: Data) async throws(AuthError) -> Profile
    /// Deletes the photo; the profile shows initials again.
    func removeAvatar() async throws(AuthError)

    /// The profile held for this session, then every change: the launch fetch, a save, a photo change and each stream event
    /// all write to it, and signing out empties it (D22). Screens observe it instead of fetching.
    func profileStates() async -> AsyncStream<Profile?>
    /// Follows `/v1/users/me/events` and writes each profile it sends to the store, the first one included (D23).
    /// Each signal that the user's notifications changed calls `onNotificationsChanged`, once, in stream order (D22).
    /// Returns when the stream ends (server close, lifetime) or the calling task is cancelled; throws when it cannot connect
    /// or the connection drops. A rejected session is ended like on any other call (D25).
    func followProfileEvents(onNotificationsChanged: @escaping @MainActor @Sendable () -> Void) async throws(AuthError)
    /// Fetches the profile into the store unless the stream is live, since the stream already keeps it current (D10, AC7).
    func refreshProfileUnlessLive() async throws(AuthError)

    /// Records `.passwordChanged` on success. Other sessions of the user are revoked by the API; this one stays.
    func changePassword(currentPassword: String, newPassword: Password) async throws(AuthError)
    /// On success a code went to `newEmail`: it is kept in memory as the pending change, replacing any earlier one (D18).
    func requestEmailChange(newEmail: Email, currentPassword: String) async throws(AuthError)
    /// The email the pending code went to; `nil` when there is none (never requested, left the screen, or the app was relaunched).
    func pendingEmailChange() async -> String?
    /// On the right code, saves the session with the same token and the new email, so the session state carries it,
    /// clears the pending change and records `.emailChanged` (D14, D27).
    func confirmEmailChange(code: VerificationCode) async throws(AuthError)
    func resendEmailChange() async throws(AuthError)
    /// Drops the pending change on this device (D18); the API row expires by itself.
    func cancelEmailChange() async
    /// What the last change came to, once: the next call returns `nil`.
    func consumeChangeStatus() async -> ChangeStatus?

    /// On success the account is gone: clears the local session, recording `.userDeleted` for Log in.
    /// The clear runs here, in the actor, so it completes even if the caller's task is cancelled afterwards.
    func deleteUser(currentPassword: String) async throws(AuthError)

    /// The signed-in devices, this one first. A rejected session is ended like on refresh.
    func devices() async throws(AuthError) -> [Device]
    /// Ends another device's session; success also when it is already gone.
    func logOutDevice(id: String) async throws(AuthError)
    /// Ends every session but this one, which stays signed in.
    func logOutOtherDevices() async throws(AuthError)

    /// Whether two-factor is on, and with how many passkeys. A rejected session is ended like on refresh.
    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus

    /// Keeps the link, replacing an earlier one, until a screen has read it (D32). Whether a change is pending is checked by the readers.
    func open(_ link: AppLink) async
    /// Keeps a `/code-link/` URL that did not parse, so the root screen takes AC7 (a notice unless a code screen is shown).
    func openMalformedLink() async
    /// The kept link first, if any, then each new one; the log in and signed-in view models route it, the code screen fills its code
    /// from it and never confirms.
    func incomingLinks() async -> AsyncStream<LinkEvent<AppLink>>
    /// The kept link has been read: nothing is replayed to the next listener.
    func discardLink() async
    /// Tells the code screen listening that a link was not used, so it shows the notice (D31).
    func reportUnusedLink() async

    /// Ends a session a call rejected, unless it changed since `startedAt` (a generation read before the call): the single owner of
    /// the rule. `.sessionExpired` records the reason Log in reads once (D58), `.signedOut` stays silent, any other error does nothing.
    /// A pending email change goes with the session.
    func endRejectedSession(startedAt: Int, error: AuthError) async
}

actor DefaultUserRepository: UserRepository {
    private let networkService: any UserNetworkService
    private let storage: any SessionStorage
    private let uploadService: any AvatarUploadService
    /// Kept in memory only: it is not a stored fact, just a message for the next Log in screen.
    private var signOutReason: SignOutReason?
    /// In memory only, like the sign-out reason: a one-shot message for the signed-in screen (D27).
    private var changeStatus: ChangeStatus?
    /// In memory only: a refresh, relaunch or leaving the code screen cancels the change (D18).
    private var pendingEmail: String?
    /// Whether `followProfileEvents()` is connected: the stream keeps the store current, so no fetch is needed (D10).
    private var isLive = false
    private let links = LinkSlot<LinkEvent<AppLink>>()

    init(networkService: any UserNetworkService, storage: any SessionStorage, uploadService: any AvatarUploadService) {
        self.networkService = networkService
        self.storage = storage
        self.uploadService = uploadService
    }

    func refreshCurrentUser() async throws(AuthError) -> User {
        // Read before the first load, so a log out and log in during the call make this refresh stale (D16).
        let startedAt = await storage.generation()
        _ = try await storedSession()
        return try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.me()
        }
    }

    func profile() async throws(AuthError) -> Profile {
        let startedAt = await storage.generation()
        let profile = try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.profile()
        }
        await store(profile, startedAt: startedAt)
        return profile
    }

    func updateProfile(username: Username?, fullName: FullName?) async throws(AuthError) -> Profile {
        let startedAt = await storage.generation()
        let profile = try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.updateProfile(username: username, fullName: fullName)
        }
        await store(profile, startedAt: startedAt)
        return profile
    }

    func uploadAvatar(jpeg: Data) async throws(AuthError) -> Profile {
        let startedAt = await storage.generation()
        let profile = try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            let target = try await networkService.requestAvatarUpload(contentLength: jpeg.count)
            try await uploadService.upload(jpeg, to: target.uploadURL, contentType: "image/jpeg")
            return try await networkService.confirmAvatar(key: target.key)
        }
        await store(profile, startedAt: startedAt)
        return profile
    }

    func removeAvatar() async throws(AuthError) {
        let startedAt = await storage.generation()
        try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.removeAvatar()
        }
        // The API answers with no profile: keep the stored one, without its photo.
        if let current = await storage.profile() {
            await store(Profile(email: current.email, username: current.username, fullName: current.fullName), startedAt: startedAt)
        }
    }

    func profileStates() async -> AsyncStream<Profile?> {
        await storage.profileStates()
    }

    func followProfileEvents(onNotificationsChanged: @escaping @MainActor @Sendable () -> Void) async throws(AuthError) {
        let startedAt = await storage.generation()
        try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            let events = try await networkService.profileEvents()
            isLive = true
            defer { isLive = false }
            do {
                for try await event in events {
                    switch event {
                    case .profile(let profile): await store(profile, startedAt: startedAt)
                    case .notificationsChanged: await onNotificationsChanged()
                    }
                }
            } catch let error as AuthError {
                throw error
            } catch {
                throw .transport
            }
        }
    }

    func refreshProfileUnlessLive() async throws(AuthError) {
        guard !isLive else { return }
        _ = try await profile()
    }

    func changePassword(currentPassword: String, newPassword: Password) async throws(AuthError) {
        let startedAt = await storage.generation()
        try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.changePassword(currentPassword: currentPassword, newPassword: newPassword)
        }
        changeStatus = .passwordChanged
    }

    func requestEmailChange(newEmail: Email, currentPassword: String) async throws(AuthError) {
        let startedAt = await storage.generation()
        try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.requestEmailChange(newEmail: newEmail, currentPassword: currentPassword)
        }
        pendingEmail = newEmail.rawValue
        // A new flow starts: a code kept from an earlier link must not prefill its code screen.
        await links.discard()
    }

    func pendingEmailChange() async -> String? {
        pendingEmail
    }

    func confirmEmailChange(code: VerificationCode) async throws(AuthError) {
        let startedAt = await storage.generation()
        _ = try await storedSession()
        let user = try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.confirmEmailChange(code: code)
        }
        let saved: Bool
        do {
            saved = try await storage.updateEmail(user.email, ifGenerationIs: startedAt)
        } catch {
            throw .unexpected
        }
        // A session replaced meanwhile is not this change's to report.
        guard saved else { return }
        pendingEmail = nil
        changeStatus = .emailChanged
    }

    func resendEmailChange() async throws(AuthError) {
        let startedAt = await storage.generation()
        try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.resendEmailChange()
        }
    }

    func cancelEmailChange() async {
        pendingEmail = nil
        await links.discard()
    }

    func consumeChangeStatus() async -> ChangeStatus? {
        defer { changeStatus = nil }
        return changeStatus
    }

    func deleteUser(currentPassword: String) async throws(AuthError) {
        let startedAt = await storage.generation()
        try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.deleteUser(currentPassword: currentPassword)
        }
        pendingEmail = nil
        await endSession(ifGenerationIs: startedAt, reason: .userDeleted)
    }

    func devices() async throws(AuthError) -> [Device] {
        let startedAt = await storage.generation()
        return try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.sessions()
        }
    }

    func logOutDevice(id: String) async throws(AuthError) {
        let startedAt = await storage.generation()
        try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.logOutSession(id: id)
        }
    }

    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus {
        let startedAt = await storage.generation()
        return try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.twoFactorStatus()
        }
    }

    func logOutOtherDevices() async throws(AuthError) {
        let startedAt = await storage.generation()
        try await endingSessionOnRejection(startedAt: startedAt) { () async throws(AuthError) in
            try await networkService.logOutOtherSessions()
        }
    }

    func sessionStates() async -> AsyncStream<SessionState> {
        await storage.states()
    }

    func open(_ link: AppLink) async {
        await links.keep(.link(link))
    }

    func openMalformedLink() async {
        await links.keep(.malformed)
    }

    func incomingLinks() async -> AsyncStream<LinkEvent<AppLink>> {
        await links.stream()
    }

    func discardLink() async {
        await links.discard()
    }

    func reportUnusedLink() async {
        await links.publish(.unused)
    }

    func consumeSignOutReason() async -> SignOutReason? {
        defer { signOutReason = nil }
        return signOutReason
    }

    func endRejectedSession(startedAt generation: Int, error: AuthError) async {
        switch error {
        case .sessionExpired:
            if await endSession(ifGenerationIs: generation, reason: .sessionExpired) { pendingEmail = nil }
        case .signedOut:
            // A silent sign-out records nothing.
            if await endSession(ifGenerationIs: generation, reason: nil) { pendingEmail = nil }
        default:
            break
        }
    }
}

private extension DefaultUserRepository {
    /// Writes to the store unless the session changed since `generation`: a late answer never lands after its own session (D22).
    func store(_ profile: Profile, startedAt generation: Int) async {
        _ = await storage.saveProfile(profile, ifGenerationIs: generation)
    }

    /// Runs a call that needs the session: a rejected session is ended, as on refresh, and a pending email change goes with it.
    /// Any other failure keeps the session.
    func endingSessionOnRejection<Result>(
        startedAt generation: Int,
        _ operation: () async throws(AuthError) -> Result
    ) async throws(AuthError) -> Result {
        do {
            return try await operation()
        } catch {
            await endRejectedSession(startedAt: generation, error: error)
            throw error
        }
    }

    /// The stored session; a store that cannot be read is like a transport error and keeps the user signed in.
    func storedSession() async throws(AuthError) -> Session {
        do {
            guard let session = try await storage.load() else { throw AuthError.signedOut }
            return session
        } catch let error as AuthError {
            throw error
        } catch {
            throw .transport
        }
    }

    /// The reason is recorded before the clear publishes signed out, so Log in finds it whenever it asks (D58),
    /// and is rolled back when the session changed meanwhile: only a refresh that really ended the session explains it.
    /// Returns whether the session was cleared: false when it changed since `generation`.
    @discardableResult
    func endSession(ifGenerationIs generation: Int, reason: SignOutReason?) async -> Bool {
        let previous = signOutReason
        if let reason { signOutReason = reason }
        let cleared = await storage.clear(ifGenerationIs: generation)
        if !cleared {
            signOutReason = previous
        }
        return cleared
    }
}
