import SwiftRoutingTestSupport
import Testing
import UIKit
@testable import Harness

@MainActor
struct ProfileViewModelTests {
    enum Load {
        @MainActor @Test static func givenProfile_whenLoad_thenPrefillsBothFieldsAndSaveIsDisabled() async {
            let sut = makeSUT(users: UserRepositoryMock(profileResult: .success(.fixture(username: "ada", fullName: "Ada Lovelace"))))

            await sut.load()

            #expect(sut.username == "ada")
            #expect(sut.fullName == "Ada Lovelace")
            #expect(sut.profile == .fixture())
            #expect(!sut.canSave)
        }

        @MainActor @Test static func givenNoUsernameNorFullName_whenLoad_thenFieldsAreEmpty() async {
            let sut = makeSUT(users: UserRepositoryMock(profileResult: .success(.fixture(username: nil, fullName: nil))))

            await sut.load()

            #expect(sut.username.isEmpty)
            #expect(sut.fullName.isEmpty)
        }

        @MainActor @Test static func givenLoadFails_whenLoad_thenShowsBannerAndKeepsSaveDisabled() async {
            let sut = makeSUT(users: UserRepositoryMock(profileResult: .failure(.transport)))

            await sut.load()

            #expect(sut.error == .transport)
            #expect(!sut.canSave)
        }
    }

    enum Live {
        /// AC5: no unsaved edit, so every field follows a change from another device.
        @MainActor @Test static func givenNoEdits_whenStoreChanges_thenEveryFieldShowsIt() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()
            let observing = Task { await sut.observeProfile() }

            await users.emitProfile(.fixture(username: "ada2", fullName: "Ada King"))
            await waitUntil { sut.username == "ada2" }
            observing.cancel()

            #expect(sut.username == "ada2")
            #expect(sut.fullName == "Ada King")
            #expect(sut.profile == .fixture(username: "ada2", fullName: "Ada King"))
            #expect(!sut.canSave)
        }

        /// AC4: the edited full name stays, the untouched username follows.
        @MainActor @Test static func givenEditedFullName_whenStoreChangesUsername_thenKeepsTheEditAndUpdatesTheRest() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()
            sut.fullName = "Ada L"
            let observing = Task { await sut.observeProfile() }

            await users.emitProfile(.fixture(username: "ada2"))
            await waitUntil { sut.username == "ada2" }
            observing.cancel()

            #expect(sut.fullName == "Ada L")
            #expect(sut.username == "ada2")
        }

        /// AC6: after a change from another device, a save sends what the user typed (last save wins).
        @MainActor @Test static func givenEditAndStoreChange_whenSave_thenSendsTheUsersValues() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()
            sut.fullName = "Ada L"
            let observing = Task { await sut.observeProfile() }
            await users.emitProfile(.fixture(username: "ada2"))
            await waitUntil { sut.username == "ada2" }
            observing.cancel()

            await sut.save()

            #expect(await users.calls.last == .updateProfile(username: Username("ada2"), fullName: FullName("Ada L")))
        }

        /// AC15: an update clears no error and moves nothing but the untouched values.
        @MainActor @Test static func givenEmptyStoreValue_whenObserving_thenKeepsTheForm() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()
            sut.username = "ada9"
            let observing = Task { await sut.observeProfile() }

            await users.emitProfile(nil)
            await users.emitProfile(.fixture(fullName: "Ada King"))
            await waitUntil { sut.fullName == "Ada King" }
            observing.cancel()

            #expect(sut.username == "ada9")
        }
    }

    enum CanSave {
        @MainActor @Test static func givenEditedUsername_whenChanged_thenSaveIsEnabled() async {
            let sut = makeSUT()
            await sut.load()

            sut.username = "ada2"

            #expect(sut.canSave)
        }

        @MainActor @Test static func givenEditedFullName_whenChanged_thenSaveIsEnabled() async {
            let sut = makeSUT()
            await sut.load()

            sut.fullName = "Ada King"

            #expect(sut.canSave)
        }

        @MainActor @Test static func givenEditThenRevert_whenChanged_thenSaveIsDisabledAgain() async {
            let sut = makeSUT()
            await sut.load()
            sut.username = "ada2"

            sut.username = "ada"

            #expect(!sut.canSave)
        }

        /// AC7: the same username in another case is no change.
        @MainActor @Test static func givenSameUsernameInOtherCase_whenChanged_thenSaveStaysDisabled() async {
            let sut = makeSUT()
            await sut.load()

            sut.username = "ADA"

            #expect(!sut.canSave)
        }

        @MainActor @Test static func givenNothingLoaded_whenTyping_thenSaveIsDisabled() {
            let sut = makeSUT()

            sut.username = "ada"

            #expect(!sut.canSave)
        }
    }

    enum Validation {
        /// ADR-0020: an error shows when the user leaves an edited field, never while typing.
        @MainActor @Test static func givenInvalidUsernameTyped_whenFocusLost_thenShowsRuleError() async {
            let sut = makeSUT()
            await sut.load()
            sut.username = "a!"

            #expect(sut.usernameError == nil)
            sut.fieldDidLoseFocus(.username)

            #expect(sut.usernameError == .invalidUsername)
        }

        @MainActor @Test static func givenShownUsernameError_whenValueBecomesValid_thenErrorGoes() async {
            let sut = makeSUT()
            await sut.load()
            sut.username = "a!"
            sut.fieldDidLoseFocus(.username)

            sut.username = "ada2"

            #expect(sut.usernameError == nil)
        }

        @MainActor @Test static func givenTooLongFullName_whenFocusLost_thenShowsRuleError() async {
            let sut = makeSUT()
            await sut.load()
            sut.fullName = String(repeating: "a", count: 51)

            sut.fieldDidLoseFocus(.fullName)

            #expect(sut.fullNameError == .invalidFullName)
        }

        @MainActor @Test static func givenUntouchedField_whenFocusLost_thenNoError() async {
            let sut = makeSUT()
            await sut.load()

            sut.fieldDidLoseFocus(.username)

            #expect(sut.usernameError == nil)
        }
    }

    enum Save {
        @MainActor @Test static func givenValidFields_whenSave_thenSendsNormalizedValuesAndPops() async {
            let users = UserRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router)
            await sut.load()
            sut.username = " Kevin_B "
            sut.fullName = "  Kevin B  "

            await sut.save()

            #expect(await users.calls.last == .updateProfile(username: Username("kevin_b"), fullName: FullName("Kevin B")))
            #expect(router.popCallCount == 1)
        }

        /// AC6, AC10: an emptied field clears it.
        @MainActor @Test static func givenEmptiedFields_whenSave_thenSendsNulls() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()
            sut.username = ""
            sut.fullName = "   "

            await sut.save()

            #expect(await users.calls.last == .updateProfile(username: nil, fullName: nil))
        }

        /// AC13: one invalid field blocks both, and each invalid field shows its own error.
        @MainActor @Test static func givenBothInvalid_whenSave_thenSendsNothingAndShowsBothErrors() async {
            let users = UserRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router)
            await sut.load()
            sut.username = "a!"
            sut.fullName = String(repeating: "a", count: 51)

            await sut.save()

            #expect(sut.usernameError == .invalidUsername)
            #expect(sut.fullNameError == .invalidFullName)
            #expect(await users.calls == [.profile])
            #expect(router.popCallCount == 0)
        }

        @MainActor @Test static func givenOneInvalid_whenSave_thenValidFieldIsNotSaved() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()
            sut.username = "a!"
            sut.fullName = "Ada King"

            await sut.save()

            #expect(sut.usernameError == .invalidUsername)
            #expect(sut.fullNameError == nil)
            #expect(await users.calls == [.profile])
        }

        @MainActor @Test static func givenUsernameTaken_whenSave_thenShowsItUnderUsernameAndStays() async {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: UserRepositoryMock(updateProfileResult: .failure(.usernameTaken)), router: router)
            await sut.load()
            sut.username = "admin"

            await sut.save()

            #expect(sut.usernameRequestError == .usernameTaken)
            #expect(sut.error == nil)
            #expect(router.popCallCount == 0)
            #expect(!sut.isSaving)
        }

        @MainActor @Test static func givenUsernameTaken_whenUsernameEdited_thenTakenErrorGoes() async {
            let sut = makeSUT(users: UserRepositoryMock(updateProfileResult: .failure(.usernameTaken)))
            await sut.load()
            sut.username = "admin"
            await sut.save()

            sut.username = "admin2"

            #expect(sut.usernameRequestError == nil)
        }

        @MainActor @Test static func givenInvalidInputFromServer_whenSave_thenShowsBanner() async {
            let sut = makeSUT(users: UserRepositoryMock(updateProfileResult: .failure(.invalidInput)))
            await sut.load()
            sut.fullName = "Ada King"

            await sut.save()

            #expect(sut.error == .invalidInput)
        }

        @MainActor @Test static func givenTransportFailure_whenSave_thenShowsBannerAndStays() async {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: UserRepositoryMock(updateProfileResult: .failure(.transport)), router: router)
            await sut.load()
            sut.fullName = "Ada King"

            await sut.save()

            #expect(sut.error == .transport)
            #expect(router.popCallCount == 0)
        }

        @MainActor @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenSessionEnded_whenSave_thenShowsNothing(error: AuthError) async {
            let sut = makeSUT(users: UserRepositoryMock(updateProfileResult: .failure(error)))
            await sut.load()
            sut.fullName = "Ada King"

            await sut.save()

            #expect(sut.error == nil)
            #expect(sut.usernameRequestError == nil)
        }

        @MainActor @Test static func givenNothingChanged_whenSave_thenSendsNothing() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()

            await sut.save()

            #expect(await users.calls == [.profile])
        }
    }

    enum ChangePhoto {
        private static let uploaded = Profile.fixture(avatarURL: URL(string: "https://cdn.example.com/avatars/u1/a.jpg"))

        @MainActor @Test static func givenPhoto_whenChangePhoto_thenSendsTheJpegThroughTheRepositoryAndSwitchesAvatar() async throws {
            let users = UserRepositoryMock(uploadAvatarResults: [.success(uploaded)])
            let sut = makeSUT(users: users)
            await sut.load()

            await sut.changePhoto(from: try picture())

            let calls = await users.calls
            #expect(calls.count == 2)
            #expect(calls.first == .profile)
            guard case .uploadAvatar(let jpeg) = calls.last else { Issue.record("no upload"); return }
            #expect(Array(jpeg.prefix(2)) == [0xFF, 0xD8])
            #expect(sut.profile?.avatarURL == URL(string: "https://cdn.example.com/avatars/u1/a.jpg"))
            #expect(sut.photoStatus == .uploaded)
        }

        @MainActor @Test static func givenUploadInFlight_whenInspected_thenIsUploadingKeepsOldAvatarAndDisablesActions() async throws {
            let users = UserRepositoryMock(uploadAvatarResults: [.success(uploaded)], holdsChanges: true)
            let sut = makeSUT(users: users)
            await sut.load()
            let data = try picture()

            let task = Task { await sut.changePhoto(from: data) }
            var started = users.heldCallStarted.makeAsyncIterator()
            await started.next()

            #expect(sut.photoStatus == .uploading)
            #expect(sut.isPhotoBusy)
            #expect(sut.profile?.avatarURL == Profile.fixture().avatarURL)
            await sut.changePhoto(from: data)
            #expect(await users.calls.filter { if case .uploadAvatar = $0 { true } else { false } }.count == 1)

            await users.release()
            await task.value
            #expect(!sut.isPhotoBusy)
        }

        @MainActor @Test static func givenUploadFails_whenChangePhoto_thenKeepsOldAvatarAndOffersRetry() async throws {
            let sut = makeSUT(users: UserRepositoryMock(uploadAvatarResults: [.failure(.unexpected)]))
            await sut.load()

            await sut.changePhoto(from: try picture())

            #expect(sut.photoStatus == .failed(.unexpected))
            #expect(sut.canRetryPhoto)
            #expect(sut.profile == .fixture())
        }

        @MainActor @Test static func givenFailedUpload_whenRetryPhoto_thenResendsTheSamePhotoAndSucceeds() async throws {
            let users = UserRepositoryMock(uploadAvatarResults: [.failure(.transport), .success(uploaded)])
            let sut = makeSUT(users: users)
            await sut.load()
            await sut.changePhoto(from: try picture())

            await sut.retryPhoto()

            let sent = await users.calls.compactMap { call -> Data? in
                if case .uploadAvatar(let jpeg) = call { jpeg } else { nil }
            }
            #expect(sent.count == 2)
            #expect(sent[0] == sent[1])
            #expect(sut.photoStatus == .uploaded)
            #expect(sut.profile?.avatarURL == URL(string: "https://cdn.example.com/avatars/u1/a.jpg"))
        }

        @MainActor @Test static func givenThrottled_whenChangePhoto_thenFailsWithTooManyAttempts() async throws {
            let sut = makeSUT(users: UserRepositoryMock(uploadAvatarResults: [.failure(.tooManyAttempts)]))
            await sut.load()

            await sut.changePhoto(from: try picture())

            #expect(sut.photoStatus == .failed(.tooManyAttempts))
            #expect(sut.profile == .fixture())
        }

        @MainActor @Test static func givenConfirmFails_whenChangePhoto_thenKeepsOldAvatar() async throws {
            let sut = makeSUT(users: UserRepositoryMock(uploadAvatarResults: [.failure(.avatarNotUploaded)]))
            await sut.load()

            await sut.changePhoto(from: try picture())

            #expect(sut.photoStatus == .failed(.avatarNotUploaded))
            #expect(sut.profile == .fixture())
        }

        @MainActor @Test static func givenUnreadablePhoto_whenChangePhoto_thenFailsWithoutAnyRequestAndOffersNoRetry() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()

            await sut.changePhoto(from: Data("not an image".utf8))

            #expect(sut.photoStatus == .failed(.invalidInput))
            #expect(!sut.canRetryPhoto)
            #expect(await users.calls == [.profile])
        }

        @MainActor @Test static func givenPickerGivesNothing_whenChangePhoto_thenFailsWithoutAnyRequest() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()

            await sut.changePhoto(from: nil)

            #expect(sut.photoStatus == .failed(.invalidInput))
            #expect(await users.calls == [.profile])
        }

        @MainActor @Test static func givenSessionEnded_whenChangePhoto_thenShowsNothing() async throws {
            let sut = makeSUT(users: UserRepositoryMock(uploadAvatarResults: [.failure(.sessionExpired)]))
            await sut.load()

            await sut.changePhoto(from: try picture())

            #expect(sut.photoStatus == .idle)
        }
    }

    enum RemovePhoto {
        @MainActor @Test static func givenPhoto_whenAskToRemove_thenAsksConfirmationAndSendsNothing() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()

            sut.askToRemovePhoto()

            #expect(sut.isConfirmingPhotoRemoval)
            #expect(await users.calls == [.profile])
        }

        @MainActor @Test static func givenConfirmed_whenRemovePhoto_thenDeletesAndShowsInitials() async {
            let users = UserRepositoryMock()
            let sut = makeSUT(users: users)
            await sut.load()

            await sut.removePhoto()

            #expect(await users.calls == [.profile, .removeAvatar])
            #expect(sut.profile?.avatarURL == nil)
            #expect(sut.profile?.initials == "AL")
            #expect(sut.photoStatus == .removed)
        }

        @MainActor @Test static func givenDeleteFails_whenRemovePhoto_thenKeepsAvatarAndFails() async {
            let sut = makeSUT(users: UserRepositoryMock(removeAvatarResult: .failure(.storageUnavailable)))
            await sut.load()

            await sut.removePhoto()

            #expect(sut.profile == .fixture())
            #expect(sut.photoStatus == .failed(.storageUnavailable))
        }

        @MainActor @Test static func givenNoPhoto_thenCannotRemove() async {
            let sut = makeSUT(users: UserRepositoryMock(profileResult: .success(.fixture(avatarURL: nil))))
            await sut.load()

            #expect(!sut.canRemovePhoto)
        }

        @MainActor @Test static func givenPhoto_thenCanRemove() async {
            let sut = makeSUT()
            await sut.load()

            #expect(sut.canRemovePhoto)
        }
    }
}

@MainActor private func makeSUT(
    users: UserRepositoryMock = UserRepositoryMock(),
    router: RouterSpy = RouterSpy(root: AppRoute.home)
) -> ProfileViewModel {
    ProfileViewModel(repository: users, imageProcessor: DefaultAvatarImageProcessor(), router: router)
}

/// A small real PNG, as the picker would hand over.
private func picture() throws -> Data {
    let renderer = UIGraphicsImageRenderer(size: CGSize(width: 64, height: 48))
    return try #require(renderer.image { context in
        UIColor.systemTeal.setFill()
        context.fill(CGRect(x: 0, y: 0, width: 64, height: 48))
    }.pngData())
}

/// Waits for a main-actor condition that an observing task will make true.
@MainActor private func waitUntil(_ condition: @MainActor () -> Bool) async {
    for _ in 0..<400 where !condition() {
        try? await Task.sleep(for: .milliseconds(5))
    }
}
