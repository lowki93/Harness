import Foundation
import Testing
@testable import Harness

@MainActor
struct ActivitiesViewModelTests {
    nonisolated static let ada = User(email: "ada@example.com")
    nonisolated static let authorizeUrl = URL(string: "https://www.strava.com/oauth/mobile/authorize?client_id=12345&redirect_uri=harness://host.example.com/strava")!
    nonisolated static let disconnected = Result<StravaStatus, AuthError>.success(.disconnected(authorizeUrl: authorizeUrl))
    nonisolated static let connected = Result<StravaStatus, AuthError>.success(.connected)
    nonisolated static let approved = StravaAuthorizationOutcome.approved(code: "code-1", scope: "read,activity:read_all,activity:write")

    typealias T = ActivitiesViewModelTests

    static func sut(
        _ repository: StravaRepositoryMock = StravaRepositoryMock(),
        authorization: StravaAuthorizationRepositoryMock = StravaAuthorizationRepositoryMock(),
        launcher: StravaAuthorizationLauncherMock = StravaAuthorizationLauncherMock()
    ) -> ActivitiesViewModel {
        ActivitiesViewModel(user: ada, repository: repository, authorization: authorization, launcher: launcher)
    }

    /// Applies `outcome` the way the screen does: the outcome arrives while the view model observes, then the stream ends.
    static func observe(_ sut: ActivitiesViewModel, _ authorization: StravaAuthorizationRepositoryMock, receiving outcome: StravaAuthorizationOutcome) async {
        await authorization.emit(outcome)
        await authorization.finish()
        await sut.observeAuthorization()
    }

    @MainActor enum Load {
        @Test static func givenNothingRead_whenCreated_thenIsLoading() {
            let sut = T.sut()

            #expect(sut.phase == .loading)
            #expect(sut.isLoading)
        }

        /// AC2.
        @Test static func givenStravaNotConfigured_whenLoad_thenIsUnavailable() async {
            let sut = T.sut(StravaRepositoryMock(statusResults: [.success(.unavailable)]))

            await sut.load()

            #expect(sut.phase == .unavailable)
            #expect(sut.error == nil)
            #expect(!sut.isLoading)
        }

        /// AC3.
        @Test static func givenNotConnected_whenLoad_thenIsDisconnected() async {
            let sut = T.sut(StravaRepositoryMock(statusResults: [T.disconnected]))

            await sut.load()

            #expect(sut.phase == .disconnected)
        }

        /// AC13, AC31: a connection made on web shows connected.
        @Test static func givenConnected_whenLoad_thenIsConnected() async {
            let sut = T.sut(StravaRepositoryMock(statusResults: [T.connected]))

            await sut.load()

            #expect(sut.phase == .connected)
        }

        /// AC18.
        @Test(arguments: [AuthError.stravaUnavailable, .transport])
        static func givenFailure_whenLoad_thenShowsTheErrorAndStopsLoading(error: AuthError) async {
            let sut = T.sut(StravaRepositoryMock(statusResults: [.failure(error)]))

            await sut.load()

            #expect(sut.error == error)
            #expect(!sut.isLoading)
        }

        @Test static func givenFailure_whenLoadAgain_thenTheErrorClears() async {
            let sut = T.sut(StravaRepositoryMock(statusResults: [.failure(.transport), T.connected]))
            await sut.load()

            await sut.load()

            #expect(sut.error == nil)
            #expect(sut.phase == .connected)
        }

        /// AC20: the repository ended the session, the state change swaps the flow, nothing to show here.
        @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenRejectedSession_whenLoad_thenShowsNothing(error: AuthError) async {
            let sut = T.sut(StravaRepositoryMock(statusResults: [.failure(error)]))

            await sut.load()

            #expect(sut.error == nil)
            #expect(sut.notice == nil)
        }

        /// AC19: any call can report that the connection ended.
        @Test(arguments: [AuthError.stravaConnectionEnded, .stravaNotConnected])
        static func givenEndedConnection_whenLoad_thenShowsTheEndedNotice(error: AuthError) async {
            let sut = T.sut(StravaRepositoryMock(statusResults: [.failure(error)]))

            await sut.load()

            #expect(sut.notice == .stravaConnectionEnded)
            #expect(sut.error == nil)
        }

        @Test static func givenNotice_whenLoadSucceeds_thenTheNoticeStays() async {
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(StravaRepositoryMock(statusResults: [T.disconnected]), authorization: authorization)
            await T.observe(sut, authorization, receiving: .cancelled)

            await sut.load()

            #expect(sut.notice == .stravaCancelled)
        }
    }

    @MainActor enum Connect {
        /// AC4, AC5: the launcher gets the authorization URL with the state the repository made, for the signed-in User.
        @Test static func givenDisconnected_whenConnect_thenHandsTheAuthorizeUrlAndStateToTheLauncher() async throws {
            let authorization = StravaAuthorizationRepositoryMock(state: "state-1")
            let launcher = StravaAuthorizationLauncherMock()
            let sut = T.sut(StravaRepositoryMock(statusResults: [T.disconnected]), authorization: authorization, launcher: launcher)
            await sut.load()

            await sut.connect()

            #expect(await authorization.calls == [.start(user: T.ada, authorizeUrl: T.authorizeUrl)])
            #expect(await launcher.urls.map(\.absoluteString) == [T.authorizeUrl.absoluteString + "&state=state-1"])
        }

        @Test(arguments: [
            [Result<StravaStatus, AuthError>.success(.unavailable)],
            [.success(.connected)],
            [.failure(.transport)],
        ])
        static func givenNotDisconnected_whenConnect_thenNothingOpens(statuses: [Result<StravaStatus, AuthError>]) async {
            let launcher = StravaAuthorizationLauncherMock()
            let sut = T.sut(StravaRepositoryMock(statusResults: statuses), launcher: launcher)
            await sut.load()

            await sut.connect()

            #expect(await launcher.urls.isEmpty)
        }

        @Test static func givenNothingRead_whenConnect_thenNothingOpens() async {
            let launcher = StravaAuthorizationLauncherMock()
            let sut = T.sut(launcher: launcher)

            await sut.connect()

            #expect(await launcher.urls.isEmpty)
        }

        /// AC12.
        @Test(.timeLimit(.minutes(1))) static func givenConnectRunning_whenConnectAgain_thenNothingHappens() async {
            let launcher = StravaAuthorizationLauncherMock(holds: true)
            let sut = T.sut(StravaRepositoryMock(statusResults: [T.disconnected]), launcher: launcher)
            await sut.load()
            let first = Task { await sut.connect() }
            var held = launcher.heldCallStarted.makeAsyncIterator()
            await held.next()

            #expect(sut.isConnecting)
            await sut.connect()
            await launcher.release()
            await first.value

            #expect(await launcher.urls.count == 1)
            #expect(!sut.isConnecting)
        }

        /// AC8: the Strava app answers through `.onOpenURL`, the closed sheet answers nothing: no outcome, no message.
        @Test static func givenNoCallback_whenConnect_thenNothingIsJudgedAndNothingShows() async {
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(StravaRepositoryMock(statusResults: [T.disconnected]), authorization: authorization)
            await sut.load()

            await sut.connect()

            #expect(await authorization.calls.contains { if case .handle = $0 { true } else { false } } == false)
            #expect(sut.notice == nil)
            #expect(sut.error == nil)
            #expect(!sut.isConnecting)
        }

        /// AC5: the sheet returns the callback URL in-process; it is judged like a return through `.onOpenURL`.
        @Test static func givenSheetCallback_whenConnect_thenTheReturnIsJudged() async throws {
            let callback = try #require(URL(string: "harness://host.example.com/strava?state=state-1&code=code-1&scope=read"))
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(
                StravaRepositoryMock(statusResults: [T.disconnected]),
                authorization: authorization,
                launcher: StravaAuthorizationLauncherMock(callback: callback)
            )
            await sut.load()

            await sut.connect()

            let expected = StravaReturn(state: "state-1", code: "code-1", scope: "read", error: nil)
            #expect(await authorization.calls.contains(.handle(expected)))
        }

        @Test static func givenCallbackThatIsNotAStravaReturn_whenConnect_thenNothingIsJudged() async throws {
            let callback = try #require(URL(string: "harness://host.example.com/other?code=code-1"))
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(
                StravaRepositoryMock(statusResults: [T.disconnected]),
                authorization: authorization,
                launcher: StravaAuthorizationLauncherMock(callback: callback)
            )
            await sut.load()

            await sut.connect()

            #expect(await authorization.calls.contains { if case .handle = $0 { true } else { false } } == false)
        }

        @Test static func givenEarlierNotice_whenConnect_thenTheNoticeClears() async {
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(StravaRepositoryMock(statusResults: [T.disconnected]), authorization: authorization)
            await T.observe(sut, authorization, receiving: .cancelled)
            await sut.load()

            await sut.connect()

            #expect(sut.notice == nil)
        }
    }

    @MainActor enum Outcome {
        /// AC6.
        @Test static func givenApprovedReturn_whenObserve_thenSavesTheConnectionAndReadsTheStatusAgain() async {
            let repository = StravaRepositoryMock(statusResults: [T.disconnected, T.connected])
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(repository, authorization: authorization)
            await sut.load()

            await T.observe(sut, authorization, receiving: T.approved)

            #expect(await repository.calls == [.status, .connect(code: "code-1", scope: "read,activity:read_all,activity:write"), .status])
            #expect(sut.phase == .connected)
            #expect(!sut.isSavingConnection)
            #expect(sut.notice == nil)
            #expect(sut.error == nil)
        }

        /// AC6, D9: placeholders show while the connection is saved.
        @Test(.timeLimit(.minutes(1))) static func givenApprovedReturn_whenSaving_thenShowsPlaceholdersUntilDone() async {
            let repository = StravaRepositoryMock(statusResults: [T.disconnected, T.connected], holdsConnect: true)
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(repository, authorization: authorization)
            await sut.load()
            let observing = Task { await T.observe(sut, authorization, receiving: T.approved) }
            var started = repository.connectStarted.makeAsyncIterator()
            await started.next()

            #expect(sut.isSavingConnection)
            await repository.release()
            await observing.value

            #expect(!sut.isSavingConnection)
        }

        @Test static func givenOutcome_whenObserve_thenItIsDiscardedAfterBeingRead() async {
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(authorization: authorization)

            await T.observe(sut, authorization, receiving: .cancelled)

            #expect(await authorization.calls == [.discardOutcome])
        }

        /// AC7, AC10.
        @Test static func givenCancelledReturn_whenObserve_thenShowsTheCancelledNoticeAndSavesNothing() async {
            let repository = StravaRepositoryMock(statusResults: [T.disconnected])
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(repository, authorization: authorization)
            await sut.load()

            await T.observe(sut, authorization, receiving: .cancelled)

            #expect(sut.notice == .stravaCancelled)
            #expect(sut.phase == .disconnected)
            #expect(await repository.calls == [.status])
        }

        /// AC9: nothing saved on Strava's side either, and the connect button stays.
        @Test static func givenScopeMissing_whenObserve_thenShowsThePermissionNoticeAndStaysDisconnected() async {
            let repository = StravaRepositoryMock(statusResults: [T.disconnected], connectResult: .failure(.stravaScopeMissing))
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(repository, authorization: authorization)
            await sut.load()

            await T.observe(sut, authorization, receiving: T.approved)

            #expect(sut.notice == .stravaScopeMissing)
            #expect(sut.error == nil)
            #expect(sut.phase == .disconnected)
            #expect(!sut.isSavingConnection)
        }

        /// AC18.
        @Test(arguments: [AuthError.stravaUnavailable, .transport])
        static func givenSaveFails_whenObserve_thenShowsTheErrorBanner(error: AuthError) async {
            let repository = StravaRepositoryMock(statusResults: [T.disconnected], connectResult: .failure(error))
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(repository, authorization: authorization)
            await sut.load()

            await T.observe(sut, authorization, receiving: T.approved)

            #expect(sut.error == error)
            #expect(sut.phase == .disconnected)
        }

        /// AC19: the ended connection reads as not connected again, with a fresh authorize URL.
        @Test(arguments: [AuthError.stravaConnectionEnded, .stravaNotConnected])
        static func givenConnectionEnded_whenObserve_thenShowsTheEndedNoticeAndReadsTheStatusAgain(error: AuthError) async {
            let repository = StravaRepositoryMock(statusResults: [T.connected, T.disconnected], connectResult: .failure(error))
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(repository, authorization: authorization)
            await sut.load()

            await T.observe(sut, authorization, receiving: T.approved)

            #expect(sut.notice == .stravaConnectionEnded)
            #expect(sut.phase == .disconnected)
        }

        /// AC20.
        @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenRejectedSession_whenObserve_thenShowsNothing(error: AuthError) async {
            let repository = StravaRepositoryMock(statusResults: [T.disconnected], connectResult: .failure(error))
            let authorization = StravaAuthorizationRepositoryMock()
            let sut = T.sut(repository, authorization: authorization)
            await sut.load()

            await T.observe(sut, authorization, receiving: T.approved)

            #expect(sut.error == nil)
            #expect(sut.notice == nil)
            #expect(!sut.isSavingConnection)
        }
    }

    @MainActor enum Disconnect {
        /// AC28.
        @Test static func givenConnected_whenRequestDisconnect_thenAsksForConfirmationAndDeletesNothing() async {
            let repository = StravaRepositoryMock(statusResults: [T.connected])
            let sut = T.sut(repository)
            await sut.load()

            sut.requestDisconnect()

            #expect(sut.isConfirmingDisconnect)
            #expect(await repository.calls == [.status])
        }

        /// AC28: Cancel changes nothing.
        @Test static func givenConfirmation_whenCancel_thenNothingChanges() async {
            let repository = StravaRepositoryMock(statusResults: [T.connected])
            let sut = T.sut(repository)
            await sut.load()
            sut.requestDisconnect()

            sut.cancelDisconnect()

            #expect(!sut.isConfirmingDisconnect)
            #expect(sut.phase == .connected)
            #expect(await repository.calls == [.status])
        }

        /// AC29.
        @Test static func givenConfirmation_whenConfirm_thenDeletesTheConnectionAndShowsNotConnected() async {
            let repository = StravaRepositoryMock(statusResults: [T.connected, T.disconnected])
            let sut = T.sut(repository)
            await sut.load()
            sut.requestDisconnect()

            await sut.confirmDisconnect()

            #expect(await repository.calls == [.status, .disconnect, .status])
            #expect(sut.phase == .disconnected)
            #expect(!sut.isConfirmingDisconnect)
            #expect(sut.error == nil)
        }

        /// AC30.
        @Test(arguments: [AuthError.stravaUnavailable, .transport])
        static func givenFailure_whenConfirm_thenShowsTheBannerAndStaysConnected(error: AuthError) async {
            let repository = StravaRepositoryMock(statusResults: [T.connected], disconnectResult: .failure(error))
            let sut = T.sut(repository)
            await sut.load()
            sut.requestDisconnect()

            await sut.confirmDisconnect()

            #expect(sut.error == error)
            #expect(sut.phase == .connected)
            #expect(await repository.calls == [.status, .disconnect])
        }

        @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenRejectedSession_whenConfirm_thenShowsNothing(error: AuthError) async {
            let repository = StravaRepositoryMock(statusResults: [T.connected], disconnectResult: .failure(error))
            let sut = T.sut(repository)
            await sut.load()

            await sut.confirmDisconnect()

            #expect(sut.error == nil)
            #expect(sut.notice == nil)
        }
    }
}
