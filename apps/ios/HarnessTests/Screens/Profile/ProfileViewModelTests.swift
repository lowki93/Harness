import SwiftRoutingTestSupport
import Testing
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

    enum Navigation {
        @MainActor @Test static func whenCancel_thenPops() {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(router: router)

            sut.cancel()

            #expect(router.popCallCount == 1)
        }
    }
}

@MainActor private func makeSUT(
    users: UserRepositoryMock = UserRepositoryMock(),
    router: RouterSpy = RouterSpy(root: AppRoute.home)
) -> ProfileViewModel {
    ProfileViewModel(repository: users, router: router)
}
