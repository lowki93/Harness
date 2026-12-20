import Foundation
import Testing
@testable import Harness

struct PasskeyAPIModelTests {
    @Test func givenPasskeysFixture_whenToModel_thenCountsThePasskeys() throws {
        let dto = try JSONDecoder().decode(PasskeysResponseAPIModel.self, from: Fixture.data("passkeys"))

        #expect(try dto.toModel() == TwoFactorStatus(passkeyCount: 2))
    }

    @Test func givenNoPasskeys_whenToModel_thenTwoFactorIsOff() throws {
        let dto = try JSONDecoder().decode(PasskeysResponseAPIModel.self, from: Data(#"{"passkeys":[],"limit":10}"#.utf8))

        let status = try dto.toModel()

        #expect(status == TwoFactorStatus(passkeyCount: 0))
        #expect(!status.isEnabled)
    }

    @Test func givenOnePasskey_whenToModel_thenTwoFactorIsOn() {
        #expect(TwoFactorStatus(passkeyCount: 1).isEnabled)
    }
}
