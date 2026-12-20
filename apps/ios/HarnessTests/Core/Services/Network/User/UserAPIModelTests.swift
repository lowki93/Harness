import Foundation
import Testing
@testable import Harness

struct UserAPIModelTests {
    @Test func givenMeFixture_whenToModel_thenUserHasEmail() throws {
        let dto = try JSONDecoder().decode(UserAPIModel.self, from: Fixture.data("me"))

        #expect(try dto.toModel() == User(email: "ada@example.com"))
    }

    @Test func givenMeFixture_whenProfileToModel_thenProfileHasEveryField() throws {
        let dto = try JSONDecoder().decode(ProfileAPIModel.self, from: Fixture.data("me"))

        #expect(try dto.toModel() == Profile.fixture())
    }

    @Test func givenNullProfileFields_whenToModel_thenProfileHasOnlyEmail() throws {
        let body = Data(#"{"email":"ada@example.com","username":null,"fullName":null,"avatarUrl":null}"#.utf8)
        let dto = try JSONDecoder().decode(ProfileAPIModel.self, from: body)

        #expect(try dto.toModel() == Profile(email: "ada@example.com"))
    }

    @Test func givenAvatarUploadFixture_whenToModel_thenKeepsUrlAndKey() throws {
        let dto = try JSONDecoder().decode(AvatarUploadAPIModel.self, from: Fixture.data("avatar-upload"))

        let upload = try dto.toModel()

        #expect(upload == AvatarUpload(uploadURL: URL(string: "https://r2.example.com/avatars/u1/abc.jpg?X-Amz-Signature=sig")!, key: "avatars/u1/abc.jpg"))
    }

    @Test func givenUnusableUploadUrl_whenToModel_thenThrows() throws {
        let body = Data(#"{"uploadUrl":"","key":"k","expiresAt":"2026-12-06T10:05:00.000Z"}"#.utf8)
        let dto = try JSONDecoder().decode(AvatarUploadAPIModel.self, from: body)

        #expect(throws: (any Error).self) { try dto.toModel() }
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
