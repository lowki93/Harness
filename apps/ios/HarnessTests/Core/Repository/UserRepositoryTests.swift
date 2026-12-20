import Foundation
import Testing
@testable import Harness

struct UserRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")

    enum Refresh {
        @Test static func givenValidSession_whenRefresh_thenReturnsUserAndKeepsSession() async throws {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let user = try await sut.refreshCurrentUser()

            #expect(user == User(email: "ada@example.com"))
            #expect(await service.calls == [.me])
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenRefresh_thenThrowsExpiredAndClears() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.refreshCurrentUser() }
            #expect(await storage.session == nil)
        }

        @Test static func givenOtherUnauthorized_whenRefresh_thenThrowsSignedOutAndClears() async {
            let service = UserNetworkServiceMock(meResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.signedOut) { _ = try await sut.refreshCurrentUser() }
            #expect(await storage.session == nil)
        }

        @Test static func givenTransportError_whenRefresh_thenThrowsTransportAndKeepsSession() async {
            let service = UserNetworkServiceMock(meResult: .failure(.transport))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.transport) { _ = try await sut.refreshCurrentUser() }
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenStorageReadError_whenRefresh_thenThrowsTransportAndKeepsSession() async {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.transport) { _ = try await sut.refreshCurrentUser() }
            #expect(await storage.clearCount == 0)
            #expect(await storage.session == UserRepositoryTests.stored)
            #expect(await service.calls.isEmpty)
        }

        @Test static func givenNoSession_whenRefresh_thenThrowsSignedOutWithoutCall() async {
            let service = UserNetworkServiceMock()
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(), uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.signedOut) { _ = try await sut.refreshCurrentUser() }
            #expect(await service.calls.isEmpty)
        }
    }

    enum SignOutReasonTests {
        @Test static func givenSessionExpired_whenConsume_thenReturnsExpiredOnceThenNil() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())
            _ = try? await sut.refreshCurrentUser()

            #expect(await sut.consumeSignOutReason() == .sessionExpired)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenSignedOut_whenConsume_thenNil() async {
            let service = UserNetworkServiceMock(meResult: .failure(.signedOut))
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())
            _ = try? await sut.refreshCurrentUser()

            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenTransportError_whenConsume_thenNil() async {
            let service = UserNetworkServiceMock(meResult: .failure(.transport))
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())
            _ = try? await sut.refreshCurrentUser()

            #expect(await sut.consumeSignOutReason() == nil)
        }

        /// Log in reads the reason as soon as signed out is published, so it is recorded before the clear (D58).
        @Test static func givenSessionExpired_whenConsumedWhileTheClearPublishes_thenReturnsExpired() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored, holds: .clear)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let refresh = Task { try await sut.refreshCurrentUser() }
            var started = storage.heldCallStarted.makeAsyncIterator()
            await started.next()
            let reason = await sut.consumeSignOutReason()
            await storage.release()
            _ = await refresh.result

            #expect(reason == .sessionExpired)
        }

        @Test static func givenNothingRefreshed_whenConsume_thenNil() async {
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: SessionStorageMock(), uploadService: AvatarUploadServiceMock())

            #expect(await sut.consumeSignOutReason() == nil)
        }
    }

    /// Run against the real storage actor, which owns the generation guard (D57).
    enum LateRefresh {
        @Test static func givenLogOutAndLogInDuringRefresh_whenLateExpiredArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired), holds: true)
            let storage = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: "harness.tests.\(UUID().uuidString)")
            try await storage.save(UserRepositoryTests.stored)
            let auth = DefaultAuthRepository(networkService: AuthNetworkServiceMock(sessionResult: .success(bob)), storage: storage)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let refresh = Task { try await sut.refreshCurrentUser() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await auth.logOut()
            try await auth.logIn(email: .fixture("bob@example.com"), password: "secret123")
            await service.release()
            _ = await refresh.result

            #expect(try await storage.load() == bob)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenLogOutAndLogInDuringStorageLoad_whenLateExpiredArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored, holds: .firstLoad)
            let auth = DefaultAuthRepository(networkService: AuthNetworkServiceMock(sessionResult: .success(bob)), storage: storage)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let refresh = Task { try await sut.refreshCurrentUser() }
            var started = storage.heldCallStarted.makeAsyncIterator()
            await started.next()
            await auth.logOut()
            try await auth.logIn(email: .fixture("bob@example.com"), password: "secret123")
            await storage.release()
            _ = await refresh.result

            #expect(await storage.session == bob)
        }

        @Test static func givenNoNewSession_whenLateExpiredArrives_thenStoredSessionIsStillCleared() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired), holds: true)
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let refresh = Task { try await sut.refreshCurrentUser() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await service.release()
            _ = await refresh.result

            #expect(await storage.session == nil)
        }
    }

    /// The four account actions, so the session rules are checked on each.
    enum Action: CaseIterable {
        case changePassword, requestEmailChange, confirmEmailChange, resendEmailChange

        func run(_ sut: DefaultUserRepository) async throws(AuthError) {
            switch self {
            case .changePassword: try await sut.changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1"))
            case .requestEmailChange: try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")
            case .confirmEmailChange: try await sut.confirmEmailChange(code: VerificationCode("482971")!)
            case .resendEmailChange: try await sut.resendEmailChange()
            }
        }
    }

    enum ChangePassword {
        @Test static func givenRightPassword_whenChangePassword_thenSendsItAndRecordsPasswordChangedOnce() async throws {
            let service = UserNetworkServiceMock()
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())

            try await sut.changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1"))

            #expect(await service.calls == [.changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1"))])
            #expect(await sut.consumeChangeStatus() == .passwordChanged)
            #expect(await sut.consumeChangeStatus() == nil)
        }

        @Test static func givenIncorrectPassword_whenChangePassword_thenThrowsKeepsSessionAndRecordsNothing() async {
            let service = UserNetworkServiceMock(changeResult: .failure(.incorrectPassword))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.incorrectPassword) {
                try await sut.changePassword(currentPassword: "nope", newPassword: .fixture("new-secret1"))
            }
            #expect(await storage.session == UserRepositoryTests.stored)
            #expect(await sut.consumeChangeStatus() == nil)
        }

        @Test static func givenTransportError_whenChangePassword_thenThrowsKeepsSessionAndRecordsNothing() async {
            let service = UserNetworkServiceMock(changeResult: .failure(.transport))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.transport) {
                try await sut.changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1"))
            }
            #expect(await storage.session == UserRepositoryTests.stored)
            #expect(await sut.consumeChangeStatus() == nil)
        }
    }

    enum DeleteUser {
        @Test static func givenRightPassword_whenDeleteUser_thenSendsItClearsSessionAndRecordsUserDeletedOnce() async throws {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            try await sut.deleteUser(currentPassword: "old-secret")

            #expect(await service.calls == [.deleteUser(currentPassword: "old-secret")])
            #expect(await storage.session == nil)
            #expect(await sut.consumeSignOutReason() == .userDeleted)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenIncorrectPassword_whenDeleteUser_thenThrowsKeepsSessionAndRecordsNothing() async {
            let service = UserNetworkServiceMock(changeResult: .failure(.incorrectPassword))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.incorrectPassword) { try await sut.deleteUser(currentPassword: "nope") }
            #expect(await storage.session == UserRepositoryTests.stored)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test(arguments: [AuthError.transport, .tooManyAttempts, .unexpected])
        static func givenOtherFailure_whenDeleteUser_thenThrowsKeepsSessionAndRecordsNothing(error: AuthError) async {
            let service = UserNetworkServiceMock(changeResult: .failure(error))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: error) { try await sut.deleteUser(currentPassword: "old-secret") }
            #expect(await storage.session == UserRepositoryTests.stored)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenSessionExpired_whenDeleteUser_thenThrowsAndEndsSessionAsExpired() async {
            let service = UserNetworkServiceMock(changeResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.sessionExpired) { try await sut.deleteUser(currentPassword: "old-secret") }
            #expect(await storage.session == nil)
            #expect(await sut.consumeSignOutReason() == .sessionExpired)
        }

        @Test static func givenSignedOut_whenDeleteUser_thenThrowsAndEndsSessionSilently() async {
            let service = UserNetworkServiceMock(changeResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.signedOut) { try await sut.deleteUser(currentPassword: "old-secret") }
            #expect(await storage.session == nil)
            #expect(await sut.consumeSignOutReason() == nil)
        }
    }

    enum AvatarCalls {
        static let target = AvatarUpload(uploadURL: URL(string: "https://r2.example.com/a.jpg")!, key: "avatars/u1/a.jpg")

        @Test static func givenPhoto_whenUploadAvatar_thenPresignsPutsWithoutTokenThenConfirmsAndReturnsProfile() async throws {
            let saved = Profile.fixture(avatarURL: URL(string: "https://cdn.example.com/new.jpg"))
            let service = UserNetworkServiceMock(profileResult: .success(saved), avatarUploadResult: .success(target))
            let uploads = AvatarUploadServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: uploads)
            let jpeg = Data([0xFF, 0xD8, 0x01, 0x02])

            let profile = try await sut.uploadAvatar(jpeg: jpeg)

            #expect(profile == saved)
            #expect(await service.calls == [.requestAvatarUpload(contentLength: 4), .confirmAvatar(key: "avatars/u1/a.jpg")])
            #expect(await uploads.uploads == [.init(data: jpeg, url: target.uploadURL, contentType: "image/jpeg")])
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenStorageRejectsThePut_whenUploadAvatar_thenThrowsSkipsConfirmAndKeepsSession() async {
            let service = UserNetworkServiceMock(avatarUploadResult: .success(target))
            let uploads = AvatarUploadServiceMock(results: [.failure(.unexpected)])
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: uploads)

            await #expect(throws: AuthError.unexpected) { _ = try await sut.uploadAvatar(jpeg: Data([1])) }
            #expect(await service.calls == [.requestAvatarUpload(contentLength: 1)])
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenConfirmFails_whenUploadAvatar_thenThrowsTheConfirmError() async {
            let service = UserNetworkServiceMock(profileResult: .failure(.avatarNotUploaded), avatarUploadResult: .success(target))
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.avatarNotUploaded) { _ = try await sut.uploadAvatar(jpeg: Data([1])) }
        }

        @Test static func givenSession_whenRemoveAvatar_thenCallsNetworkAndKeepsSession() async throws {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            try await sut.removeAvatar()

            #expect(await service.calls == [.removeAvatar])
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenThrottled_whenUploadAvatar_thenThrowsNeverPutsAndKeepsSession() async {
            let service = UserNetworkServiceMock(avatarUploadResult: .failure(.tooManyAttempts))
            let uploads = AvatarUploadServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: uploads)

            await #expect(throws: AuthError.tooManyAttempts) { _ = try await sut.uploadAvatar(jpeg: Data([1])) }
            #expect(await uploads.uploads.isEmpty)
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenRemoveAvatar_thenThrowsAndClears() async {
            let service = UserNetworkServiceMock(changeResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.sessionExpired) { try await sut.removeAvatar() }
            #expect(await storage.session == nil)
        }
    }

    enum ProfileCalls {
        @Test static func givenSession_whenProfile_thenReturnsItAndKeepsSession() async throws {
            let service = UserNetworkServiceMock(profileResult: .success(.fixture(username: "kevin")))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let profile = try await sut.profile()

            #expect(profile == .fixture(username: "kevin"))
            #expect(await service.calls == [.profile])
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenSession_whenUpdateProfile_thenSendsBothFieldsAndReturnsSavedProfile() async throws {
            let saved = Profile.fixture(username: "kevin_b", fullName: nil)
            let service = UserNetworkServiceMock(profileResult: .success(saved))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let profile = try await sut.updateProfile(username: Username("Kevin_B"), fullName: nil)

            #expect(profile == saved)
            #expect(await service.calls == [.updateProfile(username: Username("kevin_b"), fullName: nil)])
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenUsernameTaken_whenUpdateProfile_thenThrowsAndKeepsSession() async {
            let service = UserNetworkServiceMock(profileResult: .failure(.usernameTaken))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.usernameTaken) { _ = try await sut.updateProfile(username: Username("admin"), fullName: nil) }
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenProfile_thenThrowsAndClears() async {
            let service = UserNetworkServiceMock(profileResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.profile() }
            #expect(await storage.session == nil)
        }

        @Test static func givenSignedOut_whenUpdateProfile_thenThrowsAndClears() async {
            let service = UserNetworkServiceMock(profileResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.signedOut) { _ = try await sut.updateProfile(username: nil, fullName: nil) }
            #expect(await storage.session == nil)
        }

        @Test static func givenTransportError_whenProfile_thenThrowsAndKeepsSession() async {
            let service = UserNetworkServiceMock(profileResult: .failure(.transport))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.transport) { _ = try await sut.profile() }
            #expect(await storage.session == UserRepositoryTests.stored)
        }
    }

    enum EmailChange {
        @Test static func givenRequestSucceeds_whenRequestEmailChange_thenKeepsPendingInMemoryAndWritesNoStorage() async throws {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

            #expect(await service.calls == [.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")])
            #expect(await sut.pendingEmailChange() == "new@example.com")
            #expect(await storage.session == UserRepositoryTests.stored)
            #expect(await storage.clearCount == 0)
        }

        @Test static func givenPending_whenSecondRequest_thenReplacesIt() async throws {
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())
            try await sut.requestEmailChange(newEmail: .fixture("first@example.com"), currentPassword: "old-secret")

            try await sut.requestEmailChange(newEmail: .fixture("second@example.com"), currentPassword: "old-secret")

            #expect(await sut.pendingEmailChange() == "second@example.com")
        }

        @Test static func givenNewRepositoryInstance_whenPendingEmailChange_thenNone() async throws {
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let first = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
            try await first.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

            let relaunched = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            #expect(await relaunched.pendingEmailChange() == nil)
        }

        @Test static func givenRequestFails_whenRequestEmailChange_thenThrowsAndKeepsNoPending() async {
            let service = UserNetworkServiceMock(changeResult: .failure(.emailTaken))
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.emailTaken) {
                try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")
            }
            #expect(await sut.pendingEmailChange() == nil)
        }

        @Test static func givenPending_whenCancelEmailChange_thenPendingIsCleared() async throws {
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())
            try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

            await sut.cancelEmailChange()

            #expect(await sut.pendingEmailChange() == nil)
        }

        @Test static func givenRightCode_whenConfirmEmailChange_thenSavesSessionWithSameTokenAndNewEmail() async throws {
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
            try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

            try await sut.confirmEmailChange(code: try #require(VerificationCode("482971")))

            #expect(await storage.session == Session(token: "tok_abc123", email: "new@example.com"))
            #expect(await sut.pendingEmailChange() == nil)
            #expect(await sut.consumeChangeStatus() == .emailChanged)
            #expect(await sut.consumeChangeStatus() == nil)
        }

        @Test static func givenRightCode_whenConfirmEmailChange_thenSessionStatesEmitSignedInWithNewEmail() async throws {
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
            var states = await sut.sessionStates().makeAsyncIterator()
            #expect(await states.next() == .signedIn(User(email: "ada@example.com")))

            try await sut.confirmEmailChange(code: try #require(VerificationCode("482971")))

            #expect(await states.next() == .signedIn(User(email: "new@example.com")))
        }

        @Test(arguments: [AuthError.incorrectCode, .codeExpired, .emailTaken, .transport])
        static func givenFailure_whenConfirmEmailChange_thenThrowsKeepsSessionAndEmail(error: AuthError) async throws {
            let service = UserNetworkServiceMock(confirmResult: .failure(error))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
            try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

            await #expect(throws: error) { try await sut.confirmEmailChange(code: try #require(VerificationCode("482971"))) }
            #expect(await storage.session == UserRepositoryTests.stored)
            #expect(await sut.consumeChangeStatus() == nil)
        }

        @Test static func givenNoSession_whenConfirmEmailChange_thenThrowsSignedOutWithoutCall() async throws {
            let service = UserNetworkServiceMock()
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(), uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.signedOut) { try await sut.confirmEmailChange(code: try #require(VerificationCode("482971"))) }
            #expect(await service.calls.isEmpty)
        }

        @Test static func givenNoContent_whenResendEmailChange_thenSendsIt() async throws {
            let service = UserNetworkServiceMock()
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())

            try await sut.resendEmailChange()

            #expect(await service.calls == [.resendEmailChange])
        }
    }

    enum SessionEnded {
        @Test(arguments: Action.allCases)
        static func givenSessionExpired_whenAnyAccountAction_thenClearsSessionAndRecordsReason(action: Action) async {
            let service = UserNetworkServiceMock(changeResult: .failure(.sessionExpired), confirmResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.sessionExpired) { try await action.run(sut) }

            #expect(await storage.session == nil)
            #expect(await sut.consumeSignOutReason() == .sessionExpired)
        }

        @Test static func givenPending_whenConfirmFindsSessionExpired_thenPendingIsCleared() async throws {
            let service = UserNetworkServiceMock(confirmResult: .failure(.sessionExpired))
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())
            try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

            await #expect(throws: AuthError.sessionExpired) { try await sut.confirmEmailChange(code: try #require(VerificationCode("482971"))) }

            #expect(await sut.pendingEmailChange() == nil)
        }

        @Test(arguments: Action.allCases)
        static func givenSignedOut_whenAnyAccountAction_thenClearsSessionWithoutReason(action: Action) async {
            let service = UserNetworkServiceMock(changeResult: .failure(.signedOut), confirmResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            await #expect(throws: AuthError.signedOut) { try await action.run(sut) }

            #expect(await storage.session == nil)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenNewerSession_whenLateExpiredArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = UserNetworkServiceMock(changeResult: .failure(.sessionExpired), holds: true)
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let change = Task { try await sut.changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1")) }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await storage.clear()
            try await storage.save(bob)
            await service.release()
            _ = await change.result

            #expect(await storage.session == bob)
            #expect(await sut.consumeSignOutReason() == nil)
        }
    }

    // MARK: - Profile store and live stream (D22, D25)

    enum ProfileStore {
        private static let grace = Profile.fixture(username: "grace")

        @Test static func givenSession_whenProfile_thenWritesItToTheStore() async throws {
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            _ = try await sut.profile()

            #expect(await storage.storedProfile == .fixture())
        }

        @Test static func givenSession_whenUpdateProfile_thenWritesTheSavedProfileToTheStore() async throws {
            let service = UserNetworkServiceMock(profileResult: .success(grace))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            _ = try await sut.updateProfile(username: Username("grace"), fullName: FullName("Ada Lovelace"))

            #expect(await storage.storedProfile == grace)
        }

        @Test static func givenPhoto_whenUploadAvatar_thenWritesTheNewProfileToTheStore() async throws {
            let saved = Profile.fixture(avatarURL: URL(string: "https://cdn.example.com/new.jpg"))
            let service = UserNetworkServiceMock(profileResult: .success(saved))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            _ = try await sut.uploadAvatar(jpeg: Data([1]))

            #expect(await storage.storedProfile == saved)
        }

        @Test static func givenStoredProfile_whenRemoveAvatar_thenStoreKeepsItWithoutPhoto() async throws {
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
            _ = try await sut.profile()

            try await sut.removeAvatar()

            #expect(await storage.storedProfile == .fixture(avatarURL: nil))
        }

        @Test static func givenEmptyStore_whenRemoveAvatar_thenStoreStaysEmpty() async throws {
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            try await sut.removeAvatar()

            #expect(await storage.storedProfile == nil)
        }

        @Test static func givenSessionEndedMeanwhile_whenProfileArrives_thenItIsNotStored() async throws {
            let service = UserNetworkServiceMock(holds: true)
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())

            let call = Task { try await sut.profile() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await storage.clear()
            await service.release()
            _ = await call.result

            #expect(await storage.storedProfile == nil)
        }

        @Test(.timeLimit(.minutes(1))) static func givenStore_whenProfileStates_thenCurrentValueThenChanges() async throws {
            let service = UserNetworkServiceMock(profileResult: .success(grace))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
            var states = await sut.profileStates().makeAsyncIterator()

            #expect(await states.next() == .some(nil))
            _ = try await sut.profile()
            #expect(await states.next() == grace)
        }
    }

    enum LiveStream {
        private static let grace = Profile.fixture(username: "grace")

        @Test(.timeLimit(.minutes(1))) static func givenStream_whenFollow_thenEachEventIsWrittenToTheStore() async throws {
            let (sut, events, _, storage) = UserRepositoryTests.makeLive()
            var states = await sut.profileStates().makeAsyncIterator()
            _ = await states.next()
            let follow = Task { try await sut.followProfileEvents(onNotificationsChanged: {}) }

            await events.emit(.fixture())
            #expect(await states.next() == .fixture())
            await events.emit(grace)
            #expect(await states.next() == grace)
            await events.finishEvents()
            try await follow.value

            #expect(await storage.storedProfile == grace)
            #expect(await events.calls == [.profileEvents])
        }

        /// AC1: each signal reaches the caller, in order with the profiles; the stream goes on after it.
        @Test(.timeLimit(.minutes(1))) static func givenStream_whenSignalsArrive_thenCallsBackOncePerSignalAndKeepsStoringProfiles() async throws {
            let (sut, events, _, storage) = UserRepositoryTests.makeLive()
            let (signals, signal) = AsyncStream<Void>.makeStream()
            var received = signals.makeAsyncIterator()
            var states = await sut.profileStates().makeAsyncIterator()
            _ = await states.next()
            let follow = Task { try await sut.followProfileEvents(onNotificationsChanged: { signal.yield() }) }

            await events.emitNotificationsChanged()
            await received.next()
            await events.emit(grace)
            #expect(await states.next() == grace)
            await events.emitNotificationsChanged()
            await received.next()
            await events.finishEvents()
            try await follow.value

            #expect(await storage.storedProfile == grace)
        }

        @Test(.timeLimit(.minutes(1))) static func givenFollowing_whenEmailChangeConfirmed_thenNextEventStillReachesTheStore() async throws {
            let (sut, events, _, storage) = UserRepositoryTests.makeLive()
            let follow = try await UserRepositoryTests.startFollowing(sut, events)
            var states = await sut.profileStates().makeAsyncIterator()
            _ = await states.next()
            try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

            try await sut.confirmEmailChange(code: try #require(VerificationCode("482971")))
            await events.emit(grace)

            #expect(await states.next() == grace)
            #expect(await storage.session == Session(token: "tok_abc123", email: "new@example.com"))
            follow.cancel()
        }

        @Test(.timeLimit(.minutes(1))) static func givenLive_whenRefreshProfileUnlessLive_thenNoRequest() async throws {
            let (sut, events, users, _) = UserRepositoryTests.makeLive()
            let follow = try await UserRepositoryTests.startFollowing(sut, events)

            try await sut.refreshProfileUnlessLive()

            #expect(await events.calls == [.profileEvents])
            #expect(await users.calls.isEmpty)
            follow.cancel()
        }

        @Test(.timeLimit(.minutes(1))) static func givenNotLive_whenRefreshProfileUnlessLive_thenFetchesAndStores() async throws {
            let (sut, _, users, storage) = UserRepositoryTests.makeLive()

            try await sut.refreshProfileUnlessLive()

            #expect(await users.calls == [.profile])
            #expect(await storage.storedProfile == .fixture())
        }

        @Test(.timeLimit(.minutes(1))) static func givenStreamEnded_whenRefreshProfileUnlessLive_thenFetches() async throws {
            let (sut, events, users, _) = UserRepositoryTests.makeLive()
            let follow = try await UserRepositoryTests.startFollowing(sut, events)
            await events.finishEvents()
            try await follow.value

            try await sut.refreshProfileUnlessLive()

            #expect(await events.calls == [.profileEvents])
            #expect(await users.calls == [.profile])
        }

        @Test(.timeLimit(.minutes(1))) static func givenFollowCancelled_whenRefreshProfileUnlessLive_thenFetches() async throws {
            let (sut, events, users, _) = UserRepositoryTests.makeLive()
            let follow = try await UserRepositoryTests.startFollowing(sut, events)
            follow.cancel()
            try await follow.value

            try await sut.refreshProfileUnlessLive()

            #expect(await events.calls == [.profileEvents])
            #expect(await users.calls == [.profile])
        }

        @Test static func givenSessionExpiredOnStream_whenFollow_thenThrowsAndClearsLikeOtherCalls() async {
            let (sut, _, _, storage) = UserRepositoryTests.makeLive(eventsError: .sessionExpired)

            await #expect(throws: AuthError.sessionExpired) { try await sut.followProfileEvents(onNotificationsChanged: {}) }

            #expect(await storage.session == nil)
            #expect(await sut.consumeSignOutReason() == .sessionExpired)
        }

        @Test static func givenSignedOutOnStream_whenFollow_thenThrowsAndClearsSilently() async {
            let (sut, _, _, storage) = UserRepositoryTests.makeLive(eventsError: .signedOut)

            await #expect(throws: AuthError.signedOut) { try await sut.followProfileEvents(onNotificationsChanged: {}) }

            #expect(await storage.session == nil)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenTransportErrorOnConnect_whenFollow_thenThrowsAndKeepsSession() async {
            let (sut, _, _, storage) = UserRepositoryTests.makeLive(eventsError: .transport)

            await #expect(throws: AuthError.transport) { try await sut.followProfileEvents(onNotificationsChanged: {}) }

            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test(.timeLimit(.minutes(1))) static func givenConnectionLostMidStream_whenFollow_thenThrowsTransportKeepsSessionAndIsNotLive() async throws {
            let (sut, events, users, storage) = UserRepositoryTests.makeLive()
            let follow = Task { try await sut.followProfileEvents(onNotificationsChanged: {}) }
            await events.emit(.fixture())
            await events.finishEvents(throwing: .transport)

            await #expect(throws: AuthError.transport) { try await follow.value }

            #expect(await storage.session == UserRepositoryTests.stored)
            try await sut.refreshProfileUnlessLive()
            #expect(await users.calls.contains(.profile))
        }

        @Test(.timeLimit(.minutes(1))) static func givenSessionReplacedMeanwhile_whenEventArrives_thenItIsNotStored() async throws {
            let (sut, events, _, storage) = UserRepositoryTests.makeLive()
            let follow = try await UserRepositoryTests.startFollowing(sut, events)
            await storage.clear()

            await events.emit(grace)
            await events.finishEvents()
            try await follow.value

            #expect(await storage.storedProfile == nil)
        }
    }

    enum OpenLink {
        private static let code = VerificationCode("482971")!
        private static let other = VerificationCode("113355")!

        private static func makeSUT() -> DefaultUserRepository {
            DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: SessionStorageMock(session: UserRepositoryTests.stored), uploadService: AvatarUploadServiceMock())
        }

        @Test static func givenNoSubscriber_whenOpenLinkThenSubscribe_thenTheKeptLinkIsReplayed() async {
            let sut = makeSUT()

            await sut.open(.confirmEmail(code))
            var links = await sut.incomingLinks().makeAsyncIterator()

            #expect(await links.next() == .link(.confirmEmail(code)))
        }

        @Test static func givenSubscriber_whenOpenLink_thenItReceivesItAndThePendingChangeStays() async throws {
            let sut = makeSUT()
            try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")
            var links = await sut.incomingLinks().makeAsyncIterator()

            await sut.open(.confirmEmail(other))

            #expect(await links.next() == .link(.confirmEmail(other)))
            #expect(await sut.pendingEmailChange() == "new@example.com")
        }

        @Test static func givenNoSubscriber_whenOpenMalformedLinkThenSubscribe_thenItIsReplayed() async {
            let sut = makeSUT()

            await sut.openMalformedLink()
            var links = await sut.incomingLinks().makeAsyncIterator()

            #expect(await links.next() == .malformed)
        }

        @Test static func givenKeptLink_whenRequestEmailChange_thenItIsNotReplayed() async throws {
            let sut = makeSUT()
            await sut.open(.confirmEmail(code))

            try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

            #expect(await isCleared(sut))
        }

        @Test static func givenKeptLink_whenCancelEmailChange_thenItIsNotReplayed() async {
            let sut = makeSUT()
            await sut.open(.confirmEmail(code))

            await sut.cancelEmailChange()

            #expect(await isCleared(sut))
        }

        private static func isCleared(_ sut: DefaultUserRepository) async -> Bool {
            var links = await sut.incomingLinks().makeAsyncIterator()
            await sut.reportUnusedLink()
            return await links.next() == .unused
        }

        @Test static func givenKeptLink_whenDiscard_thenNothingIsReplayed() async {
            let sut = makeSUT()
            await sut.open(.confirmEmail(code))

            await sut.discardLink()
            var links = await sut.incomingLinks().makeAsyncIterator()
            await sut.reportUnusedLink()

            #expect(await links.next() == .unused)
        }
    }
}

private extension UserRepositoryTests {
    static func makeLive(eventsError: AuthError? = nil) -> (DefaultUserRepository, EventNetworkServiceMock, UserNetworkServiceMock, SessionStorageMock) {
        let users = UserNetworkServiceMock()
        let events = EventNetworkServiceMock(eventsError: eventsError)
        let storage = SessionStorageMock(session: stored)
        return (DefaultUserRepository(networkService: users, eventService: events, storage: storage, uploadService: AvatarUploadServiceMock()), events, users, storage)
    }

    /// Follows the stream and returns once its first event reached the store, so the repository is live.
    static func startFollowing(_ sut: DefaultUserRepository, _ events: EventNetworkServiceMock) async throws -> Task<Void, any Error> {
        var states = await sut.profileStates().makeAsyncIterator()
        _ = await states.next()
        let follow = Task { try await sut.followProfileEvents(onNotificationsChanged: {}) }
        await events.emit(.fixture())
        _ = await states.next()
        return follow
    }
}
