import Foundation
import Testing
import UIKit
@testable import Harness

@MainActor
struct AppFlowViewModelTests {
    /// D28: the tab icon reads the same store as Settings; with nothing in it, the email gives the initials.
    @MainActor @Test func givenEmptyStore_whenCreated_thenProfileHasOnlyTheEmail() {
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: UserRepositoryMock(), imageLoader: AvatarImageLoaderMock())

        #expect(sut.profile == Profile(email: "ada@example.com"))
    }

    /// AC13: upload, replace, remove, or a change from another Device, all land in the store.
    @MainActor @Test func givenStoreChanges_whenObserving_thenProfileFollowsEachOne() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: AvatarImageLoaderMock())
        await repository.emitProfile(.fixture(avatarURL: URL(string: "https://cdn.example.com/a.jpg")))
        await repository.finishProfiles()

        await sut.observeProfile()

        #expect(sut.profile.avatarURL == URL(string: "https://cdn.example.com/a.jpg"))
    }

    @MainActor @Test func givenPhotoRemoved_whenObserving_thenProfileHasNoPhoto() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: AvatarImageLoaderMock())
        await repository.emitProfile(.fixture(avatarURL: URL(string: "https://cdn.example.com/a.jpg")))
        await repository.emitProfile(.fixture(avatarURL: nil))
        await repository.finishProfiles()

        await sut.observeProfile()

        #expect(sut.profile.avatarURL == nil)
    }

    @MainActor @Test func givenStoreEmptied_whenObserving_thenFallsBackToTheEmail() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: AvatarImageLoaderMock())
        await repository.emitProfile(.fixture())
        await repository.emitProfile(nil)
        await repository.finishProfiles()

        await sut.observeProfile()

        #expect(sut.profile == Profile(email: "ada@example.com"))
    }

    /// AC13: the photo is loaded by the flow, not by the tab item, so it is there to draw whenever the store has a URL.
    @MainActor @Test func givenPhotoUrl_whenLoadPhoto_thenTabPhotoIsTheLoadedImage() async {
        let url = URL(string: "https://cdn.example.com/a.jpg")!
        let image = UIImage()
        let loader = AvatarImageLoaderMock(images: [url: image])
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: loader)
        await repository.emitProfile(.fixture(avatarURL: url))
        await repository.finishProfiles()
        await sut.observeProfile()

        await sut.loadPhoto()

        #expect(sut.tabPhoto === image)
        #expect(await loader.requested == [url])
    }

    @MainActor @Test func givenPhotoLoaded_whenPhotoRemovedAndLoadPhoto_thenTabPhotoIsNilWithoutALoad() async {
        let url = URL(string: "https://cdn.example.com/a.jpg")!
        let loader = AvatarImageLoaderMock(images: [url: UIImage()])
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: loader)
        await repository.emitProfile(.fixture(avatarURL: url))
        await repository.emitProfile(.fixture(avatarURL: nil))
        await repository.finishProfiles()
        await sut.observeProfile()
        await sut.loadPhoto()

        #expect(sut.tabPhoto == nil)
        #expect(await loader.requested.isEmpty)
    }

    @MainActor @Test func givenPhotoFailsToLoad_whenLoadPhoto_thenTabPhotoIsNilForTheInitials() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: AvatarImageLoaderMock())
        await repository.emitProfile(.fixture(avatarURL: URL(string: "https://cdn.example.com/a.jpg")))
        await repository.finishProfiles()
        await sut.observeProfile()

        await sut.loadPhoto()

        #expect(sut.tabPhoto == nil)
    }
}
