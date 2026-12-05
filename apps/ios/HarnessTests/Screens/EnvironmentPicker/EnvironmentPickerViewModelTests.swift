import Foundation
import Testing
@testable import Harness

@MainActor
struct EnvironmentPickerViewModelTests {
    let repository = EnvironmentRepositoryMock()
    let sut: EnvironmentPickerViewModel

    init() {
        sut = EnvironmentPickerViewModel(repository: repository)
    }

    @Test func whenLoaded_thenListsBothEnvironmentsWithStagingActive() async {
        await sut.load()

        #expect(sut.environments == [.dev, .staging])
        #expect(sut.active == .staging)
    }

    @Test func whenPickingAnEnvironment_thenTheRepositorySelectsItAndItIsActive() async {
        await sut.load()

        await sut.select(.dev)

        #expect(await repository.selections == [.dev])
        #expect(sut.active == .dev)
    }
}
