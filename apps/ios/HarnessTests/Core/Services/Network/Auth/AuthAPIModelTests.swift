import Foundation
import Testing
@testable import Harness

struct AuthAPIModelTests {
    @Test func givenSessionFixture_whenToModel_thenSessionHasTokenAndEmail() throws {
        let dto = try JSONDecoder().decode(SessionAPIModel.self, from: Fixture.data("session"))

        #expect(try dto.toModel() == Session(token: "tok_abc123", email: "ada@example.com"))
    }

    @Test func givenVerificationRequiredFixture_whenToModel_thenHasTokenAndEmail() throws {
        let dto = try JSONDecoder().decode(VerificationRequiredAPIModel.self, from: Fixture.data("verification-required"))

        #expect(try dto.toModel() == PendingVerification(email: "ada@example.com", token: "vt_abc123"))
    }

    @Test func givenPasswordResetFixture_whenToModel_thenReturnsTheResetToken() throws {
        let dto = try JSONDecoder().decode(PasswordResetAPIModel.self, from: Fixture.data("password-reset"))

        #expect(try dto.toModel() == "rt_abc123")
    }

    @Test func givenArrayWithFailingElement_whenDropFailing_thenKeepsOthers() throws {
        let values = [1, -1, 2].map(ThrowingDTO.init)

        #expect(try values.toDomainModel(.dropFailingElements) == [1, 2])
    }

    @Test func givenArrayWithFailingElement_whenAllElements_thenThrows() {
        let values = [1, -1].map(ThrowingDTO.init)

        #expect(throws: (any Error).self) { try values.toDomainModel(.allElements) }
    }

    @Test func givenSecondFactorRequiredFixture_whenToModel_thenHasTheToken() throws {
        let dto = try JSONDecoder().decode(SecondFactorRequiredAPIModel.self, from: Fixture.data("second-factor-required"))

        #expect(try dto.toModel() == PendingSecondFactor(token: "sf_abc123"))
    }

    @Test func givenPendingSecondFactor_whenPrinted_thenTheTokenIsRedacted() {
        let pending = PendingSecondFactor(token: "sf_abc123")

        #expect(!"\(pending)".contains("sf_abc123"))
        #expect(!String(reflecting: pending).contains("sf_abc123"))
    }
}

private struct ThrowingDTO: ModelConvertible {
    let value: Int

    func toModel() throws -> Int {
        if value < 0 { throw URLError(.badServerResponse) }
        return value
    }
}
