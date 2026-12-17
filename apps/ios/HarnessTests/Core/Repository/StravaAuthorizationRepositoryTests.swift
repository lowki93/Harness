import Foundation
import Testing
@testable import Harness

struct StravaAuthorizationRepositoryTests {
    typealias T = StravaAuthorizationRepositoryTests
    static let ada = User(email: "ada@example.com")
    static let adaSession = Session(token: "tok_ada", email: "ada@example.com")
    static let authorizeUrl = URL(string: "https://www.strava.com/oauth/mobile/authorize?client_id=12345&redirect_uri=harness://host.example.com/strava&response_type=code")!

    /// A counter instead of a random state, so each started request has a known one: `state-1`, `state-2`…
    let storage: SessionStorageMock
    let sut: DefaultStravaAuthorizationRepository

    init() {
        let storage = SessionStorageMock(session: Self.adaSession)
        let counter = Counter()
        self.storage = storage
        self.sut = DefaultStravaAuthorizationRepository(storage: storage, makeState: { "state-\(counter.next())" })
    }

    func approved(_ state: String) -> StravaReturn {
        StravaReturn(state: state, code: "code-1", scope: "read,activity:read_all,activity:write", error: nil)
    }

    func firstOutcome() async -> StravaAuthorizationOutcome? {
        var outcomes = await sut.outcomes().makeAsyncIterator()
        return await outcomes.next()
    }

    enum Start {
        @Test static func givenAuthorizeUrl_whenStart_thenKeepsItsQueryAndAddsAFreshState() async throws {
            let test = StravaAuthorizationRepositoryTests()

            let url = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)

            let items = try #require(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems)
            #expect(items.map(\.name) == ["client_id", "redirect_uri", "response_type", "state"])
            #expect(items.first { $0.name == "state" }?.value == "state-1")
            #expect(items.first { $0.name == "redirect_uri" }?.value == "harness://host.example.com/strava")
            #expect(url.host == "www.strava.com")
            #expect(url.path == "/oauth/mobile/authorize")
        }

        @Test static func givenTwoStarts_whenStart_thenEachHasItsOwnState() async {
            let test = StravaAuthorizationRepositoryTests()

            let first = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)
            let second = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)

            #expect(first != second)
        }

        @Test static func givenEarlierRequest_whenStartAgain_thenTheEarlierStateIsNoLongerAccepted() async {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)

            await test.sut.handle(test.approved("state-1"))

            #expect(await test.firstOutcome() == .cancelled)
        }
    }

    enum Handle {
        @Test static func givenMatchingApprovedReturn_whenHandle_thenPublishesApprovedWithCodeAndScope() async {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)

            await test.sut.handle(test.approved("state-1"))

            #expect(await test.firstOutcome() == .approved(code: "code-1", scope: "read,activity:read_all,activity:write"))
        }

        @Test static func givenAccessDenied_whenHandle_thenPublishesCancelled() async {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)

            await test.sut.handle(StravaReturn(state: "state-1", code: nil, scope: nil, error: "access_denied"))

            #expect(await test.firstOutcome() == .cancelled)
        }

        @Test static func givenStateMismatch_whenHandle_thenPublishesCancelled() async {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)

            await test.sut.handle(test.approved("forged"))

            #expect(await test.firstOutcome() == .cancelled)
        }

        @Test static func givenNoState_whenHandle_thenPublishesCancelled() async {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)

            await test.sut.handle(StravaReturn(state: nil, code: "code-1", scope: "read", error: nil))

            #expect(await test.firstOutcome() == .cancelled)
        }

        @Test(arguments: [
            StravaReturn(state: "state-1", code: nil, scope: "read", error: nil),
            StravaReturn(state: "state-1", code: "code-1", scope: nil, error: nil),
            StravaReturn(state: "state-1", code: "", scope: "read", error: nil),
            StravaReturn(state: "state-1", code: "code-1", scope: "", error: nil),
        ])
        static func givenMissingCodeOrScope_whenHandle_thenPublishesCancelled(stravaReturn: StravaReturn) async {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)

            await test.sut.handle(stravaReturn)

            #expect(await test.firstOutcome() == .cancelled)
        }

        /// D19: the pending request lives in memory only, so after a restart there is none.
        @Test static func givenNoPendingRequest_whenHandle_thenPublishesCancelled() async {
            let test = StravaAuthorizationRepositoryTests()

            await test.sut.handle(test.approved("state-1"))

            #expect(await test.firstOutcome() == .cancelled)
        }

        @Test static func givenAnotherUserSignedIn_whenHandle_thenPublishesCancelled() async throws {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)
            try await test.storage.save(Session(token: "tok_bob", email: "bob@example.com"))

            await test.sut.handle(test.approved("state-1"))

            #expect(await test.firstOutcome() == .cancelled)
        }

        /// D19: while signed out the return is ignored, and the request stays pending.
        @Test static func givenSignedOut_whenHandle_thenPublishesNothingAndKeepsTheRequest() async throws {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)
            await test.storage.clear()
            var outcomes = await test.sut.outcomes().makeAsyncIterator()

            await test.sut.handle(test.approved("state-1"))
            try await test.storage.save(T.adaSession)
            await test.sut.handle(test.approved("state-1"))

            #expect(await outcomes.next() == .approved(code: "code-1", scope: "read,activity:read_all,activity:write"))
        }

        @Test static func givenJudgedReturn_whenHandleTheSameReturnAgain_thenItIsCancelled() async {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)
            var outcomes = await test.sut.outcomes().makeAsyncIterator()

            await test.sut.handle(test.approved("state-1"))
            await test.sut.handle(test.approved("state-1"))

            #expect(await outcomes.next() == .approved(code: "code-1", scope: "read,activity:read_all,activity:write"))
            #expect(await outcomes.next() == .cancelled)
        }
    }

    enum Outcomes {
        /// A listener that starts late (the Activities screen built after the return) still gets the outcome, once.
        @Test static func givenOutcomeKept_whenDiscarded_thenALateListenerGetsNothing() async {
            let test = StravaAuthorizationRepositoryTests()
            _ = await test.sut.start(user: T.ada, authorizeUrl: T.authorizeUrl)
            await test.sut.handle(test.approved("state-1"))
            await test.sut.discardOutcome()
            var late = await test.sut.outcomes().makeAsyncIterator()

            await test.sut.handle(test.approved("state-1"))

            #expect(await late.next() == .cancelled)
        }
    }
}

/// Numbers the states, from any thread.
private final class Counter: @unchecked Sendable {
    private let lock = NSLock()
    private var value = 0

    func next() -> Int {
        lock.withLock {
            value += 1
            return value
        }
    }
}
