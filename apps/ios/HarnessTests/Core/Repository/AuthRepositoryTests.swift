import Foundation
import Testing
@testable import Harness

struct AuthRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")

    enum SignUp {
        @Test static func givenCodeSent_whenSignUp_thenReturnsVerificationRequiredAndStoresNoSession() async throws {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let outcome = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            #expect(outcome == .verificationRequired(email: "ada@example.com"))
            #expect(await storage.session == nil)
            #expect(await service.calls == [.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))])
        }

        @Test static func givenCodeSent_whenSignUp_thenKeepsThePendingVerificationInMemoryOnly() async throws {
            let keychain = TokenKeychainFake()
            let storage = KeychainSessionStorage(keychain: keychain, suiteName: "harness.tests.\(UUID().uuidString)")
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: storage)

            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            #expect(await sut.pendingEmail() == "ada@example.com")
            #expect(try await storage.load() == nil)
            #expect(try keychain.token() == nil)
        }

        @Test static func givenServiceFailure_whenSignUp_thenRethrowsAndKeepsNothing() async {
            let service = AuthNetworkServiceMock(signUpResult: .failure(.emailTaken))
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.emailTaken) {
                try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))
            }
            #expect(await storage.session == nil)
            #expect(await sut.pendingEmail() == nil)
        }
    }

    enum LogIn {
        @Test static func givenSession_whenLogIn_thenStoresTheSessionAndReturnsSignedIn() async throws {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let outcome = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

            #expect(outcome == .signedIn)
            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls == [.logIn(email: .fixture("a@b.co"), password: "secret123")])
        }

        @Test static func givenUnverifiedUser_whenLogIn_thenReturnsVerificationRequiredAndStoresNoSession() async throws {
            let pending = PendingVerification(email: "ada@example.com", token: "vt_new")
            let service = AuthNetworkServiceMock(logInResult: .success(.verificationRequired(pending)))
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let outcome = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

            #expect(outcome == .verificationRequired(email: "ada@example.com"))
            #expect(await storage.session == nil)
            #expect(await sut.pendingEmail() == "ada@example.com")
        }

        @Test static func givenPendingVerification_whenLogInSucceeds_thenForgetsIt() async throws {
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())
            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

            #expect(await sut.pendingEmail() == nil)
        }

        @Test static func givenStorageFailure_whenLogIn_thenThrowsUnexpected() async {
            let storage = SessionStorageMock(saveError: URLError(.cannotWriteToFile))
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: storage)

            await #expect(throws: AuthError.unexpected) {
                try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")
            }
        }

        @Test static func givenWrongCredentials_whenLogIn_thenThrowsInvalidCredentialsAndStoresNothing() async {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.invalidCredentials))
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.invalidCredentials) {
                try await sut.logIn(email: .fixture("a@b.co"), password: "bad")
            }
            #expect(await storage.session == nil)
        }

        @Test static func givenThrottled_whenLogIn_thenThrowsTooManyAttempts() async {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.tooManyAttempts))
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.tooManyAttempts) {
                try await sut.logIn(email: .fixture("a@b.co"), password: "bad")
            }
        }
    }

    enum Pending {
        @Test static func givenNewRepository_whenAskedForThePendingEmail_thenThereIsNone() async {
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())

            #expect(await sut.pendingEmail() == nil)
        }

        @Test static func givenPendingVerificationOfAnOldInstance_whenAppIsRelaunched_thenTheNewInstanceHasNone() async throws {
            let old = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())
            try await old.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            let relaunched = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())

            #expect(await old.pendingEmail() == "ada@example.com")
            #expect(await relaunched.pendingEmail() == nil)
        }
    }

    enum Verify {
        private static let code = VerificationCode("482971")!

        @Test static func givenPendingVerification_whenVerify_thenSavesTheSessionAndForgetsThePending() async throws {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)
            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            try await sut.verify(code: code)

            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls.last == .verify(token: "vt_abc123", code: code))
            #expect(await sut.pendingEmail() == nil)
        }

        @Test static func givenNoPendingVerification_whenVerify_thenThrowsSignedOutWithoutACall() async {
            let service = AuthNetworkServiceMock()
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.signedOut) {
                try await sut.verify(code: code)
            }
            #expect(await service.calls.isEmpty)
        }

        @Test(arguments: [AuthError.incorrectCode, .codeExpired, .tooManyAttempts, .transport, .unexpected])
        static func givenRetryableFailure_whenVerify_thenRethrowsAndKeepsThePending(error: AuthError) async throws {
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(sessionResult: .failure(error)), storage: storage)
            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            await #expect(throws: error) {
                try await sut.verify(code: code)
            }
            #expect(await sut.pendingEmail() == "ada@example.com")
            #expect(await storage.session == nil)
        }

        @Test static func givenStaleToken_whenVerify_thenClearsThePendingAndRethrowsSignedOut() async throws {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.signedOut))
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())
            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            await #expect(throws: AuthError.signedOut) {
                try await sut.verify(code: code)
            }
            #expect(await sut.pendingEmail() == nil)
        }

        @Test static func givenStorageFailure_whenVerify_thenThrowsUnexpected() async throws {
            let storage = SessionStorageMock(saveError: URLError(.cannotWriteToFile))
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: storage)
            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            await #expect(throws: AuthError.unexpected) {
                try await sut.verify(code: code)
            }
        }
    }

    enum PasswordReset {
        private static let code = VerificationCode("482971")!

        @Test static func givenEmail_whenRequestPasswordReset_thenKeepsThePendingResetInMemoryOnly() async throws {
            let service = AuthNetworkServiceMock()
            let keychain = TokenKeychainFake()
            let storage = KeychainSessionStorage(keychain: keychain, suiteName: "harness.tests.\(UUID().uuidString)")
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            #expect(await sut.pendingResetEmail() == "a@b.co")
            #expect(await service.calls == [.requestPasswordReset(email: .fixture("a@b.co"))])
            #expect(try await storage.load() == nil)
            #expect(try keychain.token() == nil)
        }

        @Test static func givenServiceFailure_whenRequestPasswordReset_thenRethrowsAndKeepsNothing() async {
            let service = AuthNetworkServiceMock(resetTokens: .failure(.tooManyAttempts))
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.tooManyAttempts) {
                try await sut.requestPasswordReset(email: .fixture("a@b.co"))
            }
            #expect(await sut.pendingResetEmail() == nil)
        }

        @Test static func givenPendingReset_whenRequestAgain_thenTheNewTokenReplacesTheOldOne() async throws {
            let service = AuthNetworkServiceMock(resetTokens: .success(["rt_first", "rt_second"]))
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())
            try await sut.requestPasswordReset(email: .fixture("a@b.co"))
            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            try await sut.resetPassword(code: code, newPassword: .fixture("secret123"))

            #expect(await service.calls.last == .confirmPasswordReset(token: "rt_second", code: code, newPassword: .fixture("secret123")))
        }

        @Test static func givenPendingReset_whenResetPassword_thenSavesTheSessionAndForgetsThePending() async throws {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)
            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            try await sut.resetPassword(code: code, newPassword: .fixture("secret123"))

            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls.last == .confirmPasswordReset(token: "rt_abc123", code: code, newPassword: .fixture("secret123")))
            #expect(await sut.pendingResetEmail() == nil)
        }

        @Test static func givenNoPendingReset_whenResetPassword_thenThrowsSignedOutWithoutACall() async {
            let service = AuthNetworkServiceMock()
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.signedOut) {
                try await sut.resetPassword(code: code, newPassword: .fixture("secret123"))
            }
            #expect(await service.calls.isEmpty)
        }

        @Test(arguments: [AuthError.incorrectCode, .codeExpired, .tooManyAttempts, .transport, .unexpected])
        static func givenFailure_whenResetPassword_thenRethrowsAndKeepsThePending(error: AuthError) async throws {
            let storage = SessionStorageMock()
            let service = AuthNetworkServiceMock(sessionResult: .failure(error))
            let sut = DefaultAuthRepository(networkService: service, storage: storage)
            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            await #expect(throws: error) {
                try await sut.resetPassword(code: code, newPassword: .fixture("secret123"))
            }
            #expect(await sut.pendingResetEmail() == "a@b.co")
            #expect(await storage.session == nil)
        }

        @Test static func givenNoContent_whenResetPassword_thenReturnsPasswordChangedWithNoSessionAndKeepsANoticeForLogIn() async throws {
            let storage = SessionStorageMock()
            let service = AuthNetworkServiceMock(confirmResetResult: .success(.passwordChanged))
            let sut = DefaultAuthRepository(networkService: service, storage: storage)
            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            let outcome = try await sut.resetPassword(code: code, newPassword: .fixture("secret123"))

            #expect(outcome == .passwordChanged)
            #expect(await storage.session == nil)
            #expect(await sut.pendingResetEmail() == nil)
            #expect(await sut.consumeLogInNotice() == .passwordReset)
            #expect(await sut.consumeLogInNotice() == nil)
        }

        @Test static func givenSession_whenResetPassword_thenReturnsSignedInWithoutANotice() async throws {
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())
            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            let outcome = try await sut.resetPassword(code: code, newPassword: .fixture("secret123"))

            #expect(outcome == .signedIn)
            #expect(await sut.consumeLogInNotice() == nil)
        }

        @Test static func givenPendingReset_whenDropPasswordReset_thenForgetsItAndThePrefill() async throws {
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())
            await sut.rememberResetEmail("ada@example.com")
            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            await sut.dropPasswordReset()

            #expect(await sut.pendingResetEmail() == nil)
            #expect(await sut.resetEmailPrefill() == nil)
        }

        @Test static func givenRememberedEmail_whenReadPrefill_thenReturnsIt() async {
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())

            await sut.rememberResetEmail("ada@example.com")

            #expect(await sut.resetEmailPrefill() == "ada@example.com")
        }
    }

    enum Resend {
        @Test static func givenPendingVerification_whenResend_thenCallsTheServiceWithTheToken() async throws {
            let service = AuthNetworkServiceMock()
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())
            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            try await sut.resendVerification()

            #expect(await service.calls.last == .resendVerification(token: "vt_abc123"))
            #expect(await sut.pendingEmail() == "ada@example.com")
        }

        @Test static func givenNoPendingVerification_whenResend_thenThrowsSignedOutWithoutACall() async {
            let service = AuthNetworkServiceMock()
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.signedOut) {
                try await sut.resendVerification()
            }
            #expect(await service.calls.isEmpty)
        }

        @Test static func givenStaleToken_whenResend_thenClearsThePendingAndRethrowsSignedOut() async throws {
            let service = AuthNetworkServiceMock(resendResult: .failure(.signedOut))
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())
            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            await #expect(throws: AuthError.signedOut) {
                try await sut.resendVerification()
            }
            #expect(await sut.pendingEmail() == nil)
        }

        @Test static func givenThrottled_whenResend_thenRethrowsAndKeepsThePending() async throws {
            let service = AuthNetworkServiceMock(resendResult: .failure(.tooManyAttempts))
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())
            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            await #expect(throws: AuthError.tooManyAttempts) {
                try await sut.resendVerification()
            }
            #expect(await sut.pendingEmail() == "ada@example.com")
        }
    }

    enum LogOut {
        @Test static func givenStoredSession_whenLogOut_thenCallsAPIAndClears() async {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await sut.logOut()

            #expect(await service.calls == [.logOut])
            #expect(await storage.session == nil)
        }

        @Test static func givenAPIFailure_whenLogOut_thenStillClears() async {
            let service = AuthNetworkServiceMock(logOutResult: .failure(.transport))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await sut.logOut()

            #expect(await storage.session == nil)
        }

        @Test static func givenHTTPError_whenLogOut_thenStillClears() async {
            let service = AuthNetworkServiceMock(logOutResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await sut.logOut()

            #expect(await service.calls == [.logOut])
            #expect(await storage.session == nil)
        }

        @Test static func givenNoSession_whenLogOut_thenNoCallAndStillClears() async {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await sut.logOut()

            #expect(await service.calls.isEmpty)
            #expect(await storage.clearCount == 1)
        }

        @Test static func givenStorageReadError_whenLogOut_thenStillClears() async {
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: storage)

            await sut.logOut()

            #expect(await storage.session == nil)
        }
    }

    enum LogOutOrder {
        @Test static func givenStoredSession_whenLogOutCallIsInFlight_thenLocalSessionIsStillStored() async {
            let service = AuthNetworkServiceMock(holds: .logOut)
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let logOut = Task { await sut.logOut() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()

            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls == [.logOut])

            await service.release()
            await logOut.value

            #expect(await storage.session == nil)
        }
    }

    /// Run against the real storage actor, which owns the generation guard (D16, D57).
    enum LateLogIn {
        @Test static func givenLogOutWhileLogInIsInFlight_whenResponseArrives_thenNothingIsSaved() async throws {
            let service = AuthNetworkServiceMock(holds: .logIn)
            let storage = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: "harness.tests.\(UUID().uuidString)")
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let logIn = Task { try await sut.logIn(email: .fixture("ada@example.com"), password: "secret123") }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.logOut()
            await service.release()
            _ = await logIn.result

            #expect(try await storage.load() == nil)
        }

        @Test static func givenAnotherSessionSavedWhileLogInIsInFlight_whenResponseArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = AuthNetworkServiceMock(holds: .logIn)
            let storage = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: "harness.tests.\(UUID().uuidString)")
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let logIn = Task { try await sut.logIn(email: .fixture("ada@example.com"), password: "secret123") }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            try await storage.save(bob)
            await service.release()
            _ = await logIn.result

            #expect(try await storage.load() == bob)
        }
    }

    enum OpenLink {
        private static let code = VerificationCode("482971")!
        private static let other = VerificationCode("113355")!

        private static func makeSUT() -> DefaultAuthRepository {
            DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())
        }

        @Test static func givenSubscriber_whenOpenLink_thenItReceivesIt() async {
            let sut = makeSUT()
            var links = await sut.incomingLinks().makeAsyncIterator()

            await sut.open(.verifyEmail(code))

            #expect(await links.next() == .link(.verifyEmail(code)))
        }

        /// Cold launch: the link arrives before any view model listens, and the first one to listen still reads it.
        @Test static func givenNoSubscriber_whenOpenLinkThenSubscribe_thenTheKeptLinkIsReplayed() async {
            let sut = makeSUT()

            await sut.open(.resetPassword(code))
            var links = await sut.incomingLinks().makeAsyncIterator()

            #expect(await links.next() == .link(.resetPassword(code)))
        }

        @Test static func givenTwoLinks_whenSubscribe_thenOnlyTheLatestIsReplayed() async {
            let sut = makeSUT()

            await sut.open(.verifyEmail(code))
            await sut.open(.verifyEmail(other))
            var links = await sut.incomingLinks().makeAsyncIterator()

            #expect(await links.next() == .link(.verifyEmail(other)))
        }

        @Test static func givenKeptLink_whenDiscard_thenNothingIsReplayed() async {
            let sut = makeSUT()
            await sut.open(.verifyEmail(code))

            await sut.discardLink()
            var links = await sut.incomingLinks().makeAsyncIterator()
            await sut.open(.verifyEmail(other))

            #expect(await links.next() == .link(.verifyEmail(other)))
        }

        /// A flow that starts or ends clears the kept link, so an old code never prefills a later code screen (like Android and web).
        @Test static func givenKeptLink_whenSignUp_thenItIsNotReplayed() async throws {
            let sut = makeSUT()
            await sut.open(.verifyEmail(code))

            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            #expect(await isCleared(sut))
        }

        @Test static func givenKeptLink_whenLogInNeedsVerification_thenItIsNotReplayed() async throws {
            let pending = PendingVerification(email: "ada@example.com", token: "t")
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(logInResult: .success(.verificationRequired(pending))), storage: SessionStorageMock())
            await sut.open(.verifyEmail(code))

            try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

            #expect(await isCleared(sut))
        }

        @Test static func givenKeptLink_whenRequestPasswordReset_thenItIsNotReplayed() async throws {
            let sut = makeSUT()
            await sut.open(.resetPassword(code))

            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            #expect(await isCleared(sut))
        }

        @Test static func givenKeptLink_whenDropPasswordReset_thenItIsNotReplayed() async {
            let sut = makeSUT()
            await sut.open(.resetPassword(code))

            await sut.dropPasswordReset()

            #expect(await isCleared(sut))
        }

        private static func isCleared(_ sut: DefaultAuthRepository) async -> Bool {
            var links = await sut.incomingLinks().makeAsyncIterator()
            await sut.reportUnusedLink()
            return await links.next() == .unused
        }

        @Test static func givenOpenLink_whenNoPendingFlow_thenPendingFlowsStayUntouched() async throws {
            let sut = makeSUT()
            try await sut.requestPasswordReset(email: .fixture("a@b.co"))

            await sut.open(.verifyEmail(code))

            #expect(await sut.pendingResetEmail() == "a@b.co")
            #expect(await sut.pendingEmail() == nil)
        }

        @Test static func givenTwoSubscribers_whenOpenLink_thenBothReceiveIt() async {
            let sut = makeSUT()
            var first = await sut.incomingLinks().makeAsyncIterator()
            var second = await sut.incomingLinks().makeAsyncIterator()

            await sut.open(.verifyEmail(code))

            #expect(await first.next() == .link(.verifyEmail(code)))
            #expect(await second.next() == .link(.verifyEmail(code)))
        }

        @Test static func givenSubscriber_whenReportUnusedLink_thenItReceivesItAndNothingIsKept() async {
            let sut = makeSUT()
            var links = await sut.incomingLinks().makeAsyncIterator()

            await sut.reportUnusedLink()
            var late = await sut.incomingLinks().makeAsyncIterator()
            await sut.open(.verifyEmail(code))

            #expect(await links.next() == .unused)
            #expect(await late.next() == .link(.verifyEmail(code)))
        }
    }

    enum SecondFactor {
        private static let code = VerificationCode("482971")!
        private static let pending = PendingSecondFactor(token: "sf_abc123")
        private static let web = URL(string: "https://harness-staging.kevinbudain.fr")!

        /// A repository that has just logged in a 2FA user.
        private static func loggedIn(
            service: AuthNetworkServiceMock = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending))),
            storage: any SessionStorage = SessionStorageMock()
        ) async throws -> DefaultAuthRepository {
            let sut = DefaultAuthRepository(networkService: service, storage: storage, webBaseURL: web)
            try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")
            return sut
        }

        @Test static func givenSecondFactorRequired_whenLogIn_thenReturnsItAndStoresNoSession() async throws {
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending))), storage: storage)

            let outcome = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

            #expect(outcome == .secondFactorRequired)
            #expect(await storage.session == nil)
            #expect(await sut.hasPendingSecondFactor())
        }

        @Test static func givenSecondFactorRequired_whenLogIn_thenKeepsTheTokenInMemoryOnly() async throws {
            let keychain = TokenKeychainFake()
            let storage = KeychainSessionStorage(keychain: keychain, suiteName: "harness.tests.\(UUID().uuidString)")

            _ = try await loggedIn(storage: storage)

            #expect(try await storage.load() == nil)
            #expect(try keychain.token() == nil)
        }

        @Test static func givenNoLogIn_thenNoSecondFactorIsPendingAndThereIsNoPasskeyURL() async {
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())

            #expect(await sut.hasPendingSecondFactor() == false)
            #expect(await sut.passkeyURL() == nil)
        }

        @Test static func givenPendingSecondFactor_whenPasskeyURL_thenPointsToTheWebMobilePageWithTheTokenInTheFragment() async throws {
            let sut = try await loggedIn()

            let url = try #require(await sut.passkeyURL())

            #expect(url.absoluteString == "https://harness-staging.kevinbudain.fr/second-factor/mobile#token=sf_abc123")
            #expect(url.query == nil)
        }

        @Test static func givenPendingSecondFactor_whenCompletePasskey_thenExchangesTheHandoffAndSavesTheSession() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)))
            let storage = SessionStorageMock()
            let sut = try await loggedIn(service: service, storage: storage)

            try await sut.completePasskey(handoffCode: "hc_abc123")

            #expect(await service.calls.last == .handoff(token: "sf_abc123", handoffCode: "hc_abc123"))
            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await sut.hasPendingSecondFactor() == false)
        }

        @Test static func givenNoPendingSecondFactor_whenCompletePasskey_thenThrowsSignedOutWithoutACall() async {
            let service = AuthNetworkServiceMock()
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.signedOut) { try await sut.completePasskey(handoffCode: "hc_abc123") }
            #expect(await service.calls.isEmpty)
        }

        @Test static func givenExpiredStep_whenCompletePasskey_thenDropsTheStepAndLeavesANoticeForLogIn() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)), secondFactorResult: .failure(.codeExpired))
            let storage = SessionStorageMock()
            let sut = try await loggedIn(service: service, storage: storage)

            await #expect(throws: AuthError.codeExpired) { try await sut.completePasskey(handoffCode: "hc_abc123") }

            #expect(await sut.hasPendingSecondFactor() == false)
            #expect(await storage.session == nil)
            #expect(await sut.consumeLogInNotice() == .secondFactorExpired)
        }

        @Test static func givenExpiredStep_whenCheckSecondFactor_thenDropsTheStepAndLeavesANoticeForLogIn() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)), checkResult: .failure(.codeExpired))
            let sut = try await loggedIn(service: service)

            await #expect(throws: AuthError.codeExpired) { try await sut.checkSecondFactor() }

            #expect(await service.calls.last == .checkSecondFactor(token: "sf_abc123"))
            #expect(await sut.hasPendingSecondFactor() == false)
            #expect(await sut.consumeLogInNotice() == .secondFactorExpired)
        }

        @Test static func givenLiveStep_whenCheckSecondFactor_thenKeepsTheStep() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)))
            let sut = try await loggedIn(service: service)

            try await sut.checkSecondFactor()

            #expect(await service.calls.last == .checkSecondFactor(token: "sf_abc123"))
            #expect(await sut.hasPendingSecondFactor())
            #expect(await sut.consumeLogInNotice() == nil)
        }

        @Test static func givenOtherFailure_whenCheckSecondFactor_thenKeepsTheStep() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)), checkResult: .failure(.transport))
            let sut = try await loggedIn(service: service)

            await #expect(throws: AuthError.transport) { try await sut.checkSecondFactor() }

            #expect(await sut.hasPendingSecondFactor())
            #expect(await sut.consumeLogInNotice() == nil)
        }

        @Test static func givenNoPendingSecondFactor_whenCheckSecondFactor_thenThrowsSignedOutWithoutACall() async {
            let service = AuthNetworkServiceMock()
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.signedOut) { try await sut.checkSecondFactor() }
            #expect(await service.calls.isEmpty)
        }

        @Test(arguments: [AuthError.transport, .unexpected, .passkeyRejected])
        static func givenOtherFailure_whenCompletePasskey_thenKeepsTheStep(error: AuthError) async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)), secondFactorResult: .failure(error))
            let sut = try await loggedIn(service: service)

            await #expect(throws: error) { try await sut.completePasskey(handoffCode: "hc_abc123") }

            #expect(await sut.hasPendingSecondFactor())
            #expect(await sut.consumeLogInNotice() == nil)
        }

        @Test static func givenPendingSecondFactor_whenSendEmailCode_thenSendsItWithTheToken() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)))
            let sut = try await loggedIn(service: service)

            try await sut.sendSecondFactorEmailCode()

            #expect(await service.calls.last == .sendSecondFactorEmailCode(token: "sf_abc123"))
        }

        @Test static func givenNoPendingSecondFactor_whenSendEmailCode_thenThrowsSignedOut() async {
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: SessionStorageMock())

            await #expect(throws: AuthError.signedOut) { try await sut.sendSecondFactorEmailCode() }
        }

        @Test static func givenExpiredStep_whenSendEmailCode_thenDropsTheStepAndLeavesANotice() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)), sendEmailCodeResult: .failure(.codeExpired))
            let sut = try await loggedIn(service: service)

            await #expect(throws: AuthError.codeExpired) { try await sut.sendSecondFactorEmailCode() }

            #expect(await sut.hasPendingSecondFactor() == false)
            #expect(await sut.consumeLogInNotice() == .secondFactorExpired)
        }

        @Test static func givenThrottled_whenSendEmailCode_thenKeepsTheStep() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)), sendEmailCodeResult: .failure(.tooManyAttempts))
            let sut = try await loggedIn(service: service)

            await #expect(throws: AuthError.tooManyAttempts) { try await sut.sendSecondFactorEmailCode() }

            #expect(await sut.hasPendingSecondFactor())
        }

        @Test static func givenRightCode_whenVerifyEmailCode_thenSavesTheSessionAndEndsTheStep() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)))
            let storage = SessionStorageMock()
            let sut = try await loggedIn(service: service, storage: storage)

            try await sut.verifySecondFactorEmailCode(code)

            #expect(await service.calls.last == .verifySecondFactorEmailCode(token: "sf_abc123", code: code))
            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await sut.hasPendingSecondFactor() == false)
        }

        @Test static func givenWrongCode_whenVerifyEmailCode_thenKeepsTheStepAndSavesNothing() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)), secondFactorResult: .failure(.incorrectCode))
            let storage = SessionStorageMock()
            let sut = try await loggedIn(service: service, storage: storage)

            await #expect(throws: AuthError.incorrectCode) { try await sut.verifySecondFactorEmailCode(code) }

            #expect(await sut.hasPendingSecondFactor())
            #expect(await storage.session == nil)
            #expect(await sut.consumeLogInNotice() == nil)
        }

        @Test static func givenFiveWrongCodes_whenVerifyEmailCode_thenTheStepEndsWithANoticeForLogIn() async throws {
            let service = AuthNetworkServiceMock(logInResult: .success(.secondFactorRequired(pending)), secondFactorResult: .failure(.codeExpired))
            let sut = try await loggedIn(service: service)

            await #expect(throws: AuthError.codeExpired) { try await sut.verifySecondFactorEmailCode(code) }

            #expect(await sut.hasPendingSecondFactor() == false)
            #expect(await sut.consumeLogInNotice() == .secondFactorExpired)
        }

        @Test static func givenPendingSecondFactor_whenDrop_thenForgetsItWithoutANotice() async throws {
            let sut = try await loggedIn()

            await sut.dropSecondFactor()

            #expect(await sut.hasPendingSecondFactor() == false)
            #expect(await sut.consumeLogInNotice() == nil)
        }
    }
}
