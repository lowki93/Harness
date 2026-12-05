import Foundation
import Testing
@testable import Harness

struct UserAPIModelTests {
    @Test func givenMeFixture_whenToModel_thenUserHasEmail() throws {
        let dto = try JSONDecoder().decode(UserAPIModel.self, from: Fixture.data("me"))

        #expect(try dto.toModel() == User(email: "ada@example.com"))
    }

    @Test func givenChangePasswordRequest_whenEncoded_thenUsesContractKeys() throws {
        let data = try JSONEncoder().encode(ChangePasswordRequestAPIModel(currentPassword: "old", newPassword: "new-secret1"))

        #expect(try JSONDecoder().decode([String: String].self, from: data) == ["currentPassword": "old", "newPassword": "new-secret1"])
    }

    @Test func givenDeleteUserRequest_whenEncoded_thenUsesContractKeys() throws {
        let data = try JSONEncoder().encode(DeleteUserRequestAPIModel(currentPassword: "old"))

        #expect(try JSONDecoder().decode([String: String].self, from: data) == ["currentPassword": "old"])
    }

    @Test func givenChangeEmailRequest_whenEncoded_thenUsesContractKeys() throws {
        let data = try JSONEncoder().encode(ChangeEmailRequestAPIModel(newEmail: "n@example.com", currentPassword: "old"))

        #expect(try JSONDecoder().decode([String: String].self, from: data) == ["newEmail": "n@example.com", "currentPassword": "old"])
    }

    @Test func givenConfirmEmailChangeRequest_whenEncoded_thenUsesContractKeys() throws {
        let data = try JSONEncoder().encode(ConfirmEmailChangeRequestAPIModel(code: "482971"))

        #expect(try JSONDecoder().decode([String: String].self, from: data) == ["code": "482971"])
    }
}
