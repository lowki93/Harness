import Foundation
import Testing
@testable import Harness

@MainActor
struct EnvironmentPickerViewModelTests {
    let store: EnvironmentStore
    let storage = SessionStorageMock(session: Session(token: "tok_abc123", email: "ada@example.com"))
    let sut: EnvironmentPickerViewModel

    init() {
        store = EnvironmentStore(defaults: UserDefaults(suiteName: "harness.tests.\(UUID().uuidString)")!)
        sut = EnvironmentPickerViewModel(store: store, storage: storage)
    }

    @Test func whenCreated_thenListsBothEnvironmentsWithStagingActive() {
        #expect(sut.environments == [.dev, .staging])
        #expect(sut.active == .staging)
    }

    @Test func givenLoggedIn_whenPickingTheOtherEnvironment_thenItIsActiveAndTheSessionIsCleared() async {
        await sut.select(.dev)

        #expect(sut.active == .dev)
        #expect(store.current == .dev)
        #expect(await storage.clearCount == 1)
        #expect(await storage.session == nil)
    }

    @Test func givenLoggedIn_whenPickingTheActiveEnvironment_thenNothingChanges() async {
        await sut.select(.staging)

        #expect(sut.active == .staging)
        #expect(await storage.clearCount == 0)
        #expect(await storage.session != nil)
    }
}
