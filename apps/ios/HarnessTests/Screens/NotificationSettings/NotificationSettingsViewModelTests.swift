import Foundation
import Testing
@testable import Harness

@MainActor
struct NotificationSettingsViewModelTests {
    private static let saved = NotificationSettings(
        newSignIn: ChannelSwitches(email: true, push: false),
        deviceLoggedOut: ChannelSwitches(email: false, push: true)
    )

    enum Load {
        /// AC15: every switch is on before anything is read.
        @MainActor @Test static func givenNothingLoaded_whenCreated_thenEverySwitchIsOnButNotEnabled() {
            let sut = NotificationSettingsViewModel(repository: NotificationRepositoryMock())

            for kind in NotificationKind.allCases {
                for channel in NotificationChannel.allCases {
                    #expect(sut.isOn(kind, channel))
                }
            }
            #expect(!sut.isLoaded)
        }

        @MainActor @Test static func givenNothingLoaded_whenCreated_thenIsLoading() {
            let sut = NotificationSettingsViewModel(repository: NotificationRepositoryMock())

            #expect(sut.isLoading)
        }

        @MainActor @Test static func givenSavedMatrix_whenLoad_thenIsNoLongerLoading() async {
            let repository = NotificationRepositoryMock(settingsResults: [.success(NotificationSettingsViewModelTests.saved)])
            let sut = NotificationSettingsViewModel(repository: repository)

            await sut.load()

            #expect(!sut.isLoading)
        }

        @MainActor @Test static func givenFailure_whenLoad_thenIsNoLongerLoading() async {
            let sut = NotificationSettingsViewModel(repository: NotificationRepositoryMock(settingsResults: [.failure(.transport)]))

            await sut.load()

            #expect(!sut.isLoading)
        }

        @MainActor @Test static func givenSavedMatrix_whenLoad_thenSwitchesShowItAndAreEnabled() async {
            let repository = NotificationRepositoryMock(settingsResults: [.success(NotificationSettingsViewModelTests.saved)])
            let sut = NotificationSettingsViewModel(repository: repository)

            await sut.load()

            #expect(sut.isLoaded)
            #expect(sut.isOn(.newSignIn, .email))
            #expect(!sut.isOn(.newSignIn, .push))
            #expect(!sut.isOn(.deviceLoggedOut, .email))
            #expect(sut.isOn(.deviceLoggedOut, .push))
        }

        @MainActor @Test static func givenFailure_whenLoad_thenShowsTheErrorAndStaysDisabled() async {
            let sut = NotificationSettingsViewModel(repository: NotificationRepositoryMock(settingsResults: [.failure(.transport)]))

            await sut.load()

            #expect(sut.error == .transport)
            #expect(!sut.isLoaded)
        }
    }

    enum Flip {
        /// AC16: one flip saves the whole matrix with that one cell changed, with no save button.
        @MainActor @Test static func givenLoadedMatrix_whenFlip_thenSavesTheFullMatrixWithThatCellChanged() async {
            let repository = NotificationRepositoryMock(settingsResults: [.success(NotificationSettingsViewModelTests.saved)])
            let sut = NotificationSettingsViewModel(repository: repository)
            await sut.load()

            await sut.set(.newSignIn, .push, to: true)

            let expectedMatrix = NotificationSettings(
                newSignIn: ChannelSwitches(email: true, push: true),
                deviceLoggedOut: ChannelSwitches(email: false, push: true)
            )
            #expect(await repository.calls.last == .updateSettings(expectedMatrix))
            #expect(sut.isOn(.newSignIn, .push))
            #expect(sut.error == nil)
        }

        /// AC17: the switch goes back to where it was and an error shows.
        @MainActor @Test static func givenSaveFails_whenFlip_thenRevertsTheSwitchAndShowsTheError() async {
            let repository = NotificationRepositoryMock(
                settingsResults: [.success(NotificationSettingsViewModelTests.saved)],
                updateResult: .failure(.transport)
            )
            let sut = NotificationSettingsViewModel(repository: repository)
            await sut.load()

            await sut.set(.deviceLoggedOut, .email, to: true)

            #expect(!sut.isOn(.deviceLoggedOut, .email))
            #expect(sut.error == .transport)
        }

        /// AC16/AC17: a flip while a save runs is refused, so the screen never shows a value the server does not hold.
        @MainActor @Test static func givenSaveRunning_whenSecondFlip_thenItIsRefusedAndSwitchesAreLocked() async {
            let repository = NotificationRepositoryMock(settingsResults: [.success(NotificationSettingsViewModelTests.saved)], holdsUpdate: true)
            let sut = NotificationSettingsViewModel(repository: repository)
            await sut.load()
            var started = repository.updateStarted.makeAsyncIterator()

            let first = Task { await sut.set(.newSignIn, .push, to: true) }
            await started.next()
            #expect(sut.isSaving)
            await sut.set(.deviceLoggedOut, .push, to: false)
            #expect(sut.isOn(.deviceLoggedOut, .push))
            await repository.releaseUpdate()
            await first.value

            #expect(!sut.isSaving)
            let updates = await repository.calls.filter { if case .updateSettings = $0 { true } else { false } }
            #expect(updates.count == 1)
        }

        /// The matrix the PUT returns is what the screen shows.
        @MainActor @Test static func givenServerReturnsAnotherMatrix_whenFlipSucceeds_thenScreenShowsTheReturnedMatrix() async {
            let returned = NotificationSettings(newSignIn: .allOn, deviceLoggedOut: ChannelSwitches(email: false, push: false))
            let repository = NotificationRepositoryMock(
                settingsResults: [.success(NotificationSettingsViewModelTests.saved)],
                updateResult: .success(returned)
            )
            let sut = NotificationSettingsViewModel(repository: repository)
            await sut.load()

            await sut.set(.newSignIn, .push, to: true)

            #expect(sut.settings == returned)
        }

        /// A failure restores the last saved matrix, which the previous successful save moved.
        @MainActor @Test static func givenEarlierFlipSaved_whenNextFlipFails_thenScreenGoesBackToThatSavedMatrix() async {
            let afterFirst = NotificationSettings(
                newSignIn: ChannelSwitches(email: true, push: true),
                deviceLoggedOut: ChannelSwitches(email: false, push: true)
            )
            let repository = NotificationRepositoryMock(
                settingsResults: [.success(NotificationSettingsViewModelTests.saved)],
                updateResults: [.success(afterFirst), .failure(.transport)]
            )
            let sut = NotificationSettingsViewModel(repository: repository)
            await sut.load()
            await sut.set(.newSignIn, .push, to: true)

            await sut.set(.deviceLoggedOut, .push, to: false)

            #expect(sut.settings == afterFirst)
            #expect(!sut.isSaving)
            #expect(sut.error == .transport)
        }

        @MainActor @Test static func givenEarlierError_whenFlipSucceeds_thenErrorClears() async {
            let repository = NotificationRepositoryMock(settingsResults: [.failure(.transport), .success(NotificationSettingsViewModelTests.saved)])
            let sut = NotificationSettingsViewModel(repository: repository)
            await sut.load()
            await sut.load()

            await sut.set(.newSignIn, .email, to: false)

            #expect(sut.error == nil)
        }

        /// The repository ended the session: the root swaps, so no error is shown, but the switch still goes back.
        @MainActor @Test static func givenRejectedSession_whenFlip_thenRevertsWithoutError() async {
            let repository = NotificationRepositoryMock(updateResult: .failure(.sessionExpired))
            let sut = NotificationSettingsViewModel(repository: repository)
            await sut.load()

            await sut.set(.newSignIn, .email, to: false)

            #expect(sut.isOn(.newSignIn, .email))
            #expect(sut.error == nil)
        }
    }
}
