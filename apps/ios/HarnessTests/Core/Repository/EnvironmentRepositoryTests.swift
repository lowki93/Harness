import Foundation
import Testing
@testable import Harness

struct EnvironmentRepositoryTests {
    let environmentStorage = EnvironmentStorageMock()
    let sessionStorage = SessionStorageMock(session: Session(token: "tok_abc123", email: "ada@example.com"))
    let sut: DefaultEnvironmentRepository

    init() {
        sut = DefaultEnvironmentRepository(environmentStorage: environmentStorage, sessionStorage: sessionStorage)
    }

    @Test func whenCreated_thenStagingIsCurrent() async {
        #expect(await sut.current() == .staging)
    }

    @Test func givenLoggedIn_whenSelectingTheOtherEnvironment_thenItIsCurrentAndTheSessionIsCleared() async {
        await sut.select(.dev)

        #expect(await sut.current() == .dev)
        #expect(await environmentStorage.saves == [.dev])
        #expect(await sessionStorage.clearCount == 1)
        #expect(await sessionStorage.session == nil)
    }

    @Test func givenLoggedIn_whenSelectingTheCurrentEnvironment_thenNothingChanges() async {
        await sut.select(.staging)

        #expect(await environmentStorage.saves.isEmpty)
        #expect(await sessionStorage.clearCount == 0)
        #expect(await sessionStorage.session != nil)
    }

    @Test func givenClearInProgress_whenSelecting_thenTheEnvironmentIsPersistedOnlyAfterTheClear() async {
        let storage = SessionStorageMock(session: Session(token: "tok_abc123", email: "ada@example.com"), holds: .clear)
        let repository = DefaultEnvironmentRepository(environmentStorage: environmentStorage, sessionStorage: storage)
        var started = storage.heldCallStarted.makeAsyncIterator()

        let selecting = Task { await repository.select(.dev) }
        await started.next()
        #expect(await environmentStorage.saves.isEmpty)

        await storage.release()
        await selecting.value
        #expect(await environmentStorage.saves == [.dev])
    }

    @Test func whenObservingStates_thenCurrentComesFirstThenEveryChange() async {
        var states = await sut.states().makeAsyncIterator()

        #expect(await states.next() == .staging)
        await sut.select(.dev)
        #expect(await states.next() == .dev)
    }
}
