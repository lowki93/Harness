import Foundation
import Testing
@testable import Harness

@MainActor
struct RootViewModelTests {
    let ada = User(email: "ada@example.com")

    @Test func givenNothingObserved_whenCreated_thenHasNoState() {
        let sut = RootViewModel(repository: UserRepositoryMock(), authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        #expect(sut.state == nil)
    }

    @Test func givenSignedOut_whenObserve_thenStateIsSignedOutAndNothingIsRefreshed() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await observe(sut, repository, emitting: [.signedOut])

        #expect(sut.state == .signedOut)
        #expect(await repository.calls == [.sessionStates])
    }

    @Test func givenSignedOutThenSaved_whenObserve_thenStateFollowsToSignedIn() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await observe(sut, repository, emitting: [.signedOut, .signedIn(ada)])

        #expect(sut.state == .signedIn(ada))
    }

    @Test func givenSignedInThenCleared_whenObserve_thenStateFollowsToSignedOut() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await observe(sut, repository, emitting: [.signedIn(ada), .signedOut])

        #expect(sut.state == .signedOut)
    }

    @Test func givenSignedIn_whenObserve_thenRefreshesTheSessionOnce() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await observe(sut, repository, emitting: [.signedIn(ada)])

        #expect(await repository.calls == [.sessionStates, .refreshCurrentUser])
    }

    @Test func givenSeveralStatesWhileSignedIn_whenObserve_thenRefreshesOnlyOnce() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await observe(sut, repository, emitting: [.signedIn(ada), .signedIn(User(email: "bob@example.com"))])

        #expect(await repository.calls.filter { $0 == .refreshCurrentUser }.count == 1)
    }

    @Test func givenRestoredSessionLoggedOutAndInAgain_whenObserve_thenRefreshesOnlyAtLaunch() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await observe(sut, repository, emitting: [.signedIn(ada), .signedOut, .signedIn(ada)])

        #expect(await repository.calls.filter { $0 == .refreshCurrentUser }.count == 1)
    }

    /// The API has just answered the log in or sign up (D16): no check follows it.
    @Test func givenSignedOutThenLoggedIn_whenObserve_thenNothingIsRefreshed() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await observe(sut, repository, emitting: [.signedOut, .signedIn(ada)])

        #expect(await repository.calls == [.sessionStates])
    }

    @Test(arguments: [AuthError.transport, .unexpected, .tooManyAttempts])
    func givenTheServerCannotAnswer_whenObserve_thenStaysSignedIn(error: AuthError) async {
        let repository = UserRepositoryMock(refreshResult: .failure(error))
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await observe(sut, repository, emitting: [.signedIn(ada)])

        #expect(sut.state == .signedIn(ada))
    }

    @Test(.timeLimit(.minutes(1))) func givenKeychainReadErrorAndStoredEmail_whenObserve_thenStateIsSignedIn() async {
        let storage = SessionStorageMock(
            session: Session(token: "tok_abc123", email: "ada@example.com"),
            loadError: SessionStorageMockError.unreadable,
            finishesStates: true
        )
        let repository = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        await sut.observe()

        #expect(sut.state == .signedIn(ada))
    }

    // MARK: - Profile stream (D25, D26)

    @Test func givenSignedOut_whenFollowProfile_thenNeverConnects() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: ClockMock())
        await observe(sut, repository, emitting: [.signedOut])

        await sut.followProfile(isActive: true)

        #expect(await repository.calls.contains(.followProfileEvents) == false)
    }

    @Test func givenNotObservedYet_whenFollowProfile_thenNeverConnects() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: ClockMock())

        await sut.followProfile(isActive: true)

        #expect(await repository.calls.isEmpty)
    }

    @Test func givenSignedInInBackground_whenFollowProfile_thenNeverConnects() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: ClockMock())
        await observe(sut, repository, emitting: [.signedIn(ada)])

        await sut.followProfile(isActive: false)

        #expect(await repository.calls.contains(.followProfileEvents) == false)
    }

    @Test(.timeLimit(.minutes(1))) func givenSignedInActive_whenFollowProfileThenCancelled_thenConnectedOnceAndReturns() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: ClockMock())
        await observe(sut, repository, emitting: [.signedIn(ada)])

        let follow = Task { await sut.followProfile(isActive: true) }
        var started = repository.followStarted.makeAsyncIterator()
        await started.next()
        follow.cancel()
        await follow.value

        #expect(await repository.calls.filter { $0 == .followProfileEvents }.count == 1)
    }

    /// AC1, AC5: each signal from the followed stream bumps the counter the screen watches.
    @Test(.timeLimit(.minutes(1))) func givenFollowing_whenNotificationsSignalArrives_thenNotificationsChangesGoesUpPerSignal() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: ClockMock())
        await observe(sut, repository, emitting: [.signedIn(ada)])
        let follow = Task { await sut.followProfile(isActive: true) }
        var started = repository.followStarted.makeAsyncIterator()
        await started.next()
        #expect(sut.notificationsChanges == 0)

        await repository.signalNotificationsChanged()
        await repository.signalNotificationsChanged()

        #expect(sut.notificationsChanges == 2)
        follow.cancel()
        await follow.value
    }

    @Test(.timeLimit(.minutes(1))) func givenConnectionFailures_whenFollowProfile_thenDelaysDoubleFromOneToThirtySeconds() async {
        let failures = [Result<Void, AuthError>](repeating: .failure(.transport), count: 7)
        let repository = UserRepositoryMock(followResults: failures)
        let clock = ClockMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: clock, jitter: { 0 })
        await observe(sut, repository, emitting: [.signedIn(ada)])

        let follow = Task { await sut.followProfile(isActive: true) }
        var started = repository.followStarted.makeAsyncIterator()
        var sleeping = clock.sleeperStarted.makeAsyncIterator()
        await started.next()
        for (index, seconds) in [1.0, 2, 4, 8, 16, 30, 30].enumerated() {
            await sleeping.next()
            clock.advance(by: .seconds(seconds) - .milliseconds(1))
            for _ in 0..<20 { await Task.yield() }
            #expect(await repository.followCallCount == index + 1)
            clock.advance(by: .milliseconds(1))
            await started.next()
            #expect(await repository.followCallCount == index + 2)
        }
        follow.cancel()
        await follow.value
    }

    @Test(.timeLimit(.minutes(1))) func givenJitter_whenFollowProfileReconnects_thenDelayGrowsByUpToAQuarter() async {
        let repository = UserRepositoryMock(followResults: [.failure(.transport)])
        let clock = ClockMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: clock, jitter: { 1 })
        await observe(sut, repository, emitting: [.signedIn(ada)])

        let follow = Task { await sut.followProfile(isActive: true) }
        var started = repository.followStarted.makeAsyncIterator()
        var sleeping = clock.sleeperStarted.makeAsyncIterator()
        await started.next()
        await sleeping.next()
        clock.advance(by: .seconds(1))
        for _ in 0..<20 { await Task.yield() }
        #expect(await repository.followCallCount == 1)
        clock.advance(by: .milliseconds(250))
        await started.next()
        #expect(await repository.followCallCount == 2)
        follow.cancel()
        await follow.value
    }

    @Test(.timeLimit(.minutes(1))) func givenStreamEndedByTheServer_whenFollowProfile_thenReconnectsAfterOneSecond() async {
        let repository = UserRepositoryMock(followResults: [.success(())])
        let clock = ClockMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: clock, jitter: { 0 })
        await observe(sut, repository, emitting: [.signedIn(ada)])

        let follow = Task { await sut.followProfile(isActive: true) }
        var started = repository.followStarted.makeAsyncIterator()
        var sleeping = clock.sleeperStarted.makeAsyncIterator()
        await started.next()
        await sleeping.next()
        clock.advance(by: .seconds(1))
        await started.next()
        follow.cancel()
        await follow.value

        #expect(await repository.followCallCount == 2)
    }

    @Test(.timeLimit(.minutes(1)), arguments: [AuthError.sessionExpired, .signedOut])
    func givenRejectedSession_whenFollowProfile_thenStopsWithoutReconnecting(error: AuthError) async {
        let repository = UserRepositoryMock(followResults: [.failure(error)])
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: ClockMock(), jitter: { 0 })
        await observe(sut, repository, emitting: [.signedIn(ada)])

        await sut.followProfile(isActive: true)

        #expect(await repository.followCallCount == 1)
    }

    @Test(.timeLimit(.minutes(1))) func givenWaitingToReconnect_whenCancelled_thenReturnsAndNeverReconnects() async {
        let repository = UserRepositoryMock(followResults: [.failure(.transport)])
        let clock = ClockMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: clock, jitter: { 0 })
        await observe(sut, repository, emitting: [.signedIn(ada)])

        let follow = Task { await sut.followProfile(isActive: true) }
        var sleeping = clock.sleeperStarted.makeAsyncIterator()
        await sleeping.next()
        follow.cancel()
        await follow.value
        clock.advance(by: .seconds(60))

        #expect(await repository.followCallCount == 1)
    }

    @Test(.timeLimit(.minutes(1))) func givenSessionEndedWhileWaiting_whenReconnectDue_thenStopsInsteadOfConnecting() async {
        let repository = UserRepositoryMock(followResults: [.failure(.transport)])
        let clock = ClockMock()
        let sut = RootViewModel(repository: repository, authRepository: AuthRepositoryMock(), stravaAuthorization: StravaAuthorizationRepositoryMock(), clock: clock, jitter: { 0 })
        await repository.emit(.signedIn(ada))
        let observing = Task { await sut.observe() }
        while sut.state != .signedIn(ada) { await Task.yield() }
        let follow = Task { await sut.followProfile(isActive: true) }
        var sleeping = clock.sleeperStarted.makeAsyncIterator()
        await sleeping.next()
        await repository.emit(.signedOut)
        while sut.state != .signedOut { await Task.yield() }
        clock.advance(by: .seconds(1))
        await follow.value
        observing.cancel()

        #expect(await repository.followCallCount == 1)
    }
}

extension RootViewModelTests {
    private static let code = VerificationCode("482971")!

    @Test func givenAuthLinkUrl_whenOpen_thenHandsItToTheAuthRepositoryOnly() async {
        let users = UserRepositoryMock()
        let auth = AuthRepositoryMock()
        let sut = RootViewModel(repository: users, authRepository: auth, stravaAuthorization: StravaAuthorizationRepositoryMock())

        await sut.open(url: URL(string: "https://harness-staging.kevinbudain.fr/code-link/verify#482971")!)

        #expect(await auth.calls == [.open(.verifyEmail(Self.code))])
        #expect(await users.calls.isEmpty)
    }

    @Test func givenAppLinkUrl_whenOpen_thenHandsItToTheUserRepositoryOnly() async {
        let users = UserRepositoryMock()
        let auth = AuthRepositoryMock()
        let sut = RootViewModel(repository: users, authRepository: auth, stravaAuthorization: StravaAuthorizationRepositoryMock())

        await sut.open(.app(.confirmEmail(Self.code)))

        #expect(await users.calls == [.open(.confirmEmail(Self.code))])
        #expect(await auth.calls.isEmpty)
    }

    /// The link that started the app arrived before the root screen existed (D32): the root takes it once it appears.
    @Test func givenPendingUrl_whenOpenPendingLink_thenOpensItOnce() async {
        let auth = AuthRepositoryMock()
        var pending: URL? = URL(string: "https://harness-staging.kevinbudain.fr/code-link/verify#482971")
        let sut = RootViewModel(repository: UserRepositoryMock(), authRepository: auth, stravaAuthorization: StravaAuthorizationRepositoryMock(), takePendingURL: { defer { pending = nil }; return pending })

        await sut.openPendingLink()
        await sut.openPendingLink()

        #expect(await auth.calls == [.open(.verifyEmail(Self.code))])
    }

    @Test(arguments: ["harness://host.example.com/code-link/verify#482971", "harness://host.example.com/code-link/verify#4829", "harness://host.example.com/code-link/unknown#482971"])
    func givenCodeLinkOnHarnessScheme_whenOpen_thenIsIgnored(address: String) async {
        let users = UserRepositoryMock()
        let auth = AuthRepositoryMock()
        let sut = RootViewModel(repository: users, authRepository: auth, stravaAuthorization: StravaAuthorizationRepositoryMock())

        await sut.open(url: URL(string: address)!)

        #expect(await users.calls.isEmpty)
        #expect(await auth.calls.isEmpty)
    }

    @Test(arguments: ["/code-link/verify#4829", "/code-link/unknown#482971", "/code-link/reset"])
    func givenMalformedCodeLinkUrl_whenOpen_thenHandsItAsMalformed(path: String) async {
        let users = UserRepositoryMock()
        let auth = AuthRepositoryMock()
        let sut = RootViewModel(repository: users, authRepository: auth, stravaAuthorization: StravaAuthorizationRepositoryMock())

        await sut.open(url: URL(string: "https://harness-staging.kevinbudain.fr" + path)!)

        #expect(await users.calls == [.openMalformedLink])
        #expect(await auth.calls.isEmpty)
    }

    @Test func givenOtherUrl_whenOpen_thenIgnoresIt() async {
        let users = UserRepositoryMock()
        let auth = AuthRepositoryMock()
        let sut = RootViewModel(repository: users, authRepository: auth, stravaAuthorization: StravaAuthorizationRepositoryMock())

        await sut.open(url: URL(string: "https://harness-staging.kevinbudain.fr/profile")!)

        #expect(await users.calls.isEmpty)
        #expect(await auth.calls.isEmpty)
    }
}

private extension RootViewModelTests {
    /// Emits the states, ends the stream, then waits for the observation, which returns once its launch check is done.
    func observe(_ sut: RootViewModel, _ repository: UserRepositoryMock, emitting states: [SessionState]) async {
        for state in states { await repository.emit(state) }
        await repository.finishStates()
        await sut.observe()
    }

    // MARK: - Strava return (D27, D32)

    /// The return reaches the pending authorization, whatever host Strava was given.
    @Test func givenStravaReturnURL_whenOpen_thenTheAuthorizationRepositoryJudgesIt() async {
        let authorization = StravaAuthorizationRepositoryMock()
        let sut = RootViewModel(repository: UserRepositoryMock(), authRepository: AuthRepositoryMock(), stravaAuthorization: authorization)

        await sut.open(url: URL(string: "harness://harness-staging.kevinbudain.fr/strava?state=s1&code=c1&scope=read")!)

        #expect(await authorization.calls == [.handle(StravaReturn(state: "s1", code: "c1", scope: "read", error: nil))])
    }

    @Test func givenOtherHarnessURL_whenOpen_thenNothingIsJudged() async {
        let authorization = StravaAuthorizationRepositoryMock()
        let sut = RootViewModel(repository: UserRepositoryMock(), authRepository: AuthRepositoryMock(), stravaAuthorization: authorization)

        await sut.open(url: URL(string: "harness://harness-staging.kevinbudain.fr/other?code=c1")!)

        #expect(await authorization.calls.isEmpty)
    }
}
