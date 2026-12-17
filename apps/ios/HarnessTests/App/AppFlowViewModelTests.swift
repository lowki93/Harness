import Foundation
import Testing
import UIKit
@testable import Harness

@MainActor
struct AppFlowViewModelTests {
    /// D28: the tab icon reads the same store as Settings; with nothing in it, the email gives the initials.
    @MainActor @Test func givenEmptyStore_whenCreated_thenProfileHasOnlyTheEmail() {
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: UserRepositoryMock(), imageLoader: AvatarImageLoaderMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        #expect(sut.profile == Profile(email: "ada@example.com"))
    }

    /// AC13: upload, replace, remove, or a change from another Device, all land in the store.
    @MainActor @Test func givenStoreChanges_whenObserving_thenProfileFollowsEachOne() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: AvatarImageLoaderMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())
        await repository.emitProfile(.fixture(avatarURL: URL(string: "https://cdn.example.com/a.jpg")))
        await repository.finishProfiles()

        await sut.observeProfile()

        #expect(sut.profile.avatarURL == URL(string: "https://cdn.example.com/a.jpg"))
    }

    @MainActor @Test func givenPhotoRemoved_whenObserving_thenProfileHasNoPhoto() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: AvatarImageLoaderMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())
        await repository.emitProfile(.fixture(avatarURL: URL(string: "https://cdn.example.com/a.jpg")))
        await repository.emitProfile(.fixture(avatarURL: nil))
        await repository.finishProfiles()

        await sut.observeProfile()

        #expect(sut.profile.avatarURL == nil)
    }

    @MainActor @Test func givenStoreEmptied_whenObserving_thenFallsBackToTheEmail() async {
        let repository = UserRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: AvatarImageLoaderMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())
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
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: loader, stravaAuthorization: StravaAuthorizationRepositoryMock())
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
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: loader, stravaAuthorization: StravaAuthorizationRepositoryMock())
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
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: repository, imageLoader: AvatarImageLoaderMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())
        await repository.emitProfile(.fixture(avatarURL: URL(string: "https://cdn.example.com/a.jpg")))
        await repository.finishProfiles()
        await sut.observeProfile()

        await sut.loadPhoto()

        #expect(sut.tabPhoto == nil)
    }

    // MARK: - Tabs and the Strava return (AC1, D3)

    /// AC1: Activities comes first in the bar, but the app still opens on Settings.
    @MainActor @Test func givenFlowCreated_whenReadingTheSelectedTab_thenItIsSettings() {
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: UserRepositoryMock(), imageLoader: AvatarImageLoaderMock(), stravaAuthorization: StravaAuthorizationRepositoryMock())

        #expect(sut.selectedTab == .settings)
    }

    @MainActor @Test func givenTabsInOrder_thenActivitiesComesFirst() {
        #expect(AppTab.allCases == [.activities, .notifications, .settings])
    }

    /// AC6, AC7: whatever the Strava return came to, the User lands on Activities, where the result shows.
    @MainActor @Test(arguments: [
        StravaAuthorizationOutcome.cancelled,
        .approved(code: "code-1", scope: "read"),
    ])
    func givenStravaReturn_whenObserving_thenSelectsActivities(outcome: StravaAuthorizationOutcome) async {
        let authorization = StravaAuthorizationRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: UserRepositoryMock(), imageLoader: AvatarImageLoaderMock(), stravaAuthorization: authorization)
        await authorization.emit(outcome)
        await authorization.finish()

        await sut.observeStravaReturns()

        #expect(sut.selectedTab == .activities)
    }

    @MainActor @Test func givenNoStravaReturn_whenObserving_thenTheTabStaysOnSettings() async {
        let authorization = StravaAuthorizationRepositoryMock()
        let sut = AppFlowViewModel(user: User(email: "ada@example.com"), userRepository: UserRepositoryMock(), imageLoader: AvatarImageLoaderMock(), stravaAuthorization: authorization)
        await authorization.finish()

        await sut.observeStravaReturns()

        #expect(sut.selectedTab == .settings)
    }
}
