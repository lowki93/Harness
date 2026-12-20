import Foundation
import Testing
@testable import Harness

private let current = Device.fixture(id: "me", label: "Harness app on iPhone", isCurrent: true)
private let other = Device.fixture(id: "other", label: "Chrome on macOS")
private let third = Device.fixture(id: "third", label: nil)

@MainActor
struct DevicesViewModelTests {
    enum Load {
        @MainActor @Test static func givenCurrentListedLast_whenLoad_thenThisDeviceComesFirst() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([other, third, current])])
            let sut = makeSUT(repository)

            await sut.load()

            #expect(sut.devices.map(\.id) == ["me", "other", "third"])
            #expect(await repository.calls == [.devices])
        }

        @MainActor @Test static func givenOnlyThisDevice_whenLoad_thenNoOtherDevice() async {
            let sut = makeSUT(SessionRepositoryMock(devicesResults: [.success([current])]))

            await sut.load()

            #expect(!sut.hasOtherDevices)
        }

        @MainActor @Test static func givenAnotherDevice_whenLoad_thenHasOtherDevices() async {
            let sut = makeSUT(SessionRepositoryMock(devicesResults: [.success([current, other])]))

            await sut.load()

            #expect(sut.hasOtherDevices)
            #expect(sut.otherDevices.map(\.id) == ["other"])
            #expect(sut.thisDevice?.id == "me")
        }

        @MainActor @Test static func givenFailure_whenLoad_thenErrorIsSetAndListEmpty() async {
            let sut = makeSUT(SessionRepositoryMock(devicesResults: [.failure(.transport)]))

            await sut.load()

            #expect(sut.error == .transport)
            #expect(sut.devices.isEmpty)
        }

        @MainActor @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenSessionEnded_whenLoad_thenNoBanner(error: AuthError) async {
            let sut = makeSUT(SessionRepositoryMock(devicesResults: [.failure(error)]))

            await sut.load()

            #expect(sut.error == nil)
        }
    }

    enum LogOutOne {
        @MainActor @Test static func givenOtherDevice_whenLogOut_thenCallsTheRouteThenReloads() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, other]), .success([current])])
            let sut = makeSUT(repository)
            await sut.load()

            await sut.logOut(other)

            #expect(await repository.calls == [.devices, .logOutDevice(id: "other"), .devices])
            #expect(sut.devices.map(\.id) == ["me"])
            #expect(!sut.hasOtherDevices)
        }

        @MainActor @Test static func givenFailure_whenLogOut_thenBannerAndListUnchanged() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, other])], changeResult: .failure(.transport))
            let sut = makeSUT(repository)
            await sut.load()

            await sut.logOut(other)

            #expect(sut.error == .transport)
            #expect(sut.devices.map(\.id) == ["me", "other"])
            #expect(await repository.calls == [.devices, .logOutDevice(id: "other")])
        }

        @MainActor @Test static func givenBannerShown_whenLogOutSucceeds_thenBannerGoes() async {
            let repository = SessionRepositoryMock(devicesResults: [.failure(.transport), .success([current])])
            let sut = makeSUT(repository)
            await sut.load()
            #expect(sut.error == .transport)

            await sut.logOut(other)

            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenLabelledDevice_whenLogOutSucceeds_thenNamesTheDevice() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, other]), .success([current])])
            let sut = makeSUT(repository)
            await sut.load()

            await sut.logOut(other)

            #expect(sut.loggedOutDevice == other)
        }

        @MainActor @Test static func givenUnlabelledDevice_whenLogOutSucceeds_thenKeepsTheDevice() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, third]), .success([current])])
            let sut = makeSUT(repository)
            await sut.load()

            await sut.logOut(third)

            #expect(sut.loggedOutDevice == third)
        }

        @MainActor @Test static func givenFailure_whenLogOut_thenNoDeviceStatus() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, other])], changeResult: .failure(.transport))
            let sut = makeSUT(repository)
            await sut.load()

            await sut.logOut(other)

            #expect(sut.loggedOutDevice == nil)
        }

        @MainActor @Test static func givenDeviceStatus_whenOthersLoggedOut_thenDeviceStatusGoes() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, other, third])])
            let sut = makeSUT(repository)
            await sut.load()
            await sut.logOut(other)
            #expect(sut.loggedOutDevice != nil)

            await sut.confirmLogOutOthers()

            #expect(sut.loggedOutDevice == nil)
            #expect(sut.showsOthersLoggedOut)
        }
    }

    enum LogOutOthers {
        @MainActor @Test static func whenRequested_thenAsksForConfirmationAndCallsNothing() async {
            let repository = SessionRepositoryMock()
            let sut = makeSUT(repository)

            sut.requestLogOutOthers()

            #expect(sut.isConfirmingLogOutOthers)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test static func givenConfirmation_whenCancelled_thenCallsNothing() async {
            let repository = SessionRepositoryMock()
            let sut = makeSUT(repository)
            sut.requestLogOutOthers()

            sut.cancelLogOutOthers()

            #expect(!sut.isConfirmingLogOutOthers)
            #expect(await repository.calls.isEmpty)
            #expect(!sut.showsOthersLoggedOut)
        }

        @MainActor @Test static func givenConfirmation_whenConfirmed_thenCallsTheRouteReloadsAndShowsStatus() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, other]), .success([current])])
            let sut = makeSUT(repository)
            await sut.load()
            sut.requestLogOutOthers()

            await sut.confirmLogOutOthers()

            #expect(await repository.calls == [.devices, .logOutOtherDevices, .devices])
            #expect(sut.devices.map(\.id) == ["me"])
            #expect(sut.showsOthersLoggedOut)
            #expect(!sut.isConfirmingLogOutOthers)
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenFailure_whenConfirmed_thenBannerListUnchangedAndNoStatus() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, other])], changeResult: .failure(.unexpected))
            let sut = makeSUT(repository)
            await sut.load()
            sut.requestLogOutOthers()

            await sut.confirmLogOutOthers()

            #expect(sut.error == .unexpected)
            #expect(sut.devices.map(\.id) == ["me", "other"])
            #expect(!sut.showsOthersLoggedOut)
        }

        @MainActor @Test static func givenStatusShown_whenAnotherDeviceLoggedOut_thenStatusGoes() async {
            let repository = SessionRepositoryMock(devicesResults: [.success([current, other, third])])
            let sut = makeSUT(repository)
            await sut.load()
            await sut.confirmLogOutOthers()
            #expect(sut.showsOthersLoggedOut)

            await sut.logOut(other)

            #expect(!sut.showsOthersLoggedOut)
        }
    }
}

@MainActor private func makeSUT(_ repository: SessionRepositoryMock = SessionRepositoryMock()) -> DevicesViewModel {
    DevicesViewModel(repository: repository)
}
