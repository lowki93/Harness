import Foundation
import Testing
@testable import Harness

@MainActor
struct AppFlowViewModelTests {
    /// D28: the tab icon reads the same store as Settings; with nothing in it, the email gives the initials.
    @MainActor @Test func givenEmptyStore_whenCreated_thenProfileHasOnlyTheEmail() {
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: UserRepositoryMock())

        #expect(sut.profile == Profile(email: "ada@example.com"))
    }

    /// AC13: upload, replace, remove, or a change from another Device, all land in the store.
    @MainActor @Test func givenStoreChanges_whenObserving_thenProfileFollowsEachOne() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository)
        await repository.emitProfile(.fixture(avatarURL: URL(string: "https://cdn.example.com/a.jpg")))
        await repository.finishProfiles()

        await sut.observeProfile()

        #expect(sut.profile.avatarURL == URL(string: "https://cdn.example.com/a.jpg"))
    }

    @MainActor @Test func givenPhotoRemoved_whenObserving_thenProfileHasNoPhoto() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository)
        await repository.emitProfile(.fixture(avatarURL: URL(string: "https://cdn.example.com/a.jpg")))
        await repository.emitProfile(.fixture(avatarURL: nil))
        await repository.finishProfiles()

        await sut.observeProfile()

        #expect(sut.profile.avatarURL == nil)
    }

    @MainActor @Test func givenStoreEmptied_whenObserving_thenFallsBackToTheEmail() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository)
        await repository.emitProfile(.fixture())
        await repository.emitProfile(nil)
        await repository.finishProfiles()

        await sut.observeProfile()

        #expect(sut.profile == Profile(email: "ada@example.com"))
    }
}
