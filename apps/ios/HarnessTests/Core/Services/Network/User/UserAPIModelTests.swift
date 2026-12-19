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

    @Test func givenSessionsFixture_whenToModel_thenDevicesKeepLabelDatesAndCurrent() throws {
        let dto = try JSONDecoder().decode(SessionsResponseAPIModel.self, from: Fixture.data("sessions"))

        let devices = try dto.toModel()

        #expect(devices == [
            Device(
                id: "7b1f6c1e-3f4a-4a54-9c1e-0d2a6b1f0001",
                label: "Harness app on iPhone",
                signedInAt: Date(timeIntervalSince1970: 1_795_858_200),
                lastActiveAt: Date(timeIntervalSince1970: 1_796_544_000),
                isCurrent: true
            ),
            Device(
                id: "7b1f6c1e-3f4a-4a54-9c1e-0d2a6b1f0002",
                label: nil,
                signedInAt: Date(timeIntervalSince1970: 1_794_477_600),
                lastActiveAt: Date(timeIntervalSince1970: 1_794_650_400),
                isCurrent: false
            ),
        ])
    }

    @Test func givenMalformedDate_whenToModel_thenThrows() throws {
        let body = Data(#"{"sessions":[{"id":"a","label":null,"signedInAt":"yesterday","lastActiveAt":"2026-11-14T10:00:00Z","current":false}]}"#.utf8)
        let dto = try JSONDecoder().decode(SessionsResponseAPIModel.self, from: body)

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
