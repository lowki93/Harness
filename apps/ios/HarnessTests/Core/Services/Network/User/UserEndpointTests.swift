import Foundation
import Testing
@testable import Harness

struct UserEndpointTests {
    @Test func givenMe_thenGetsAndRequiresAuthentication() {
        let sut = UserEndpoint.me

        #expect(sut.path == "/v1/users/me")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.headers.isEmpty)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenEvents_thenGetsTheStreamAuthenticated() {
        let sut = UserEndpoint.events

        #expect(sut.path == "/v1/users/me/events")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenUpdateProfile_thenPutsAuthenticatedWithBothFields() throws {
        let sut = UserEndpoint.updateProfile(username: Username("ada"), fullName: FullName("Ada Lovelace"))

        #expect(sut.path == "/v1/users/me/profile")
        #expect(sut.method == .put)
        #expect(sut.requiresAuthentication)
        #expect(try Self.json(sut) == ["username": "ada", "fullName": "Ada Lovelace"])
    }

    @Test func givenClearedFields_whenUpdateProfile_thenSendsExplicitNulls() throws {
        let sut = UserEndpoint.updateProfile(username: nil, fullName: nil)

        let body = try String(decoding: #require(sut.body), as: UTF8.self)

        #expect(body.contains(#""username":null"#))
        #expect(body.contains(#""fullName":null"#))
    }

    @Test func givenRequestAvatarUpload_thenPostsAuthenticatedWithTypeAndLength() throws {
        let sut = UserEndpoint.requestAvatarUpload(contentType: "image/jpeg", contentLength: 1234)

        #expect(sut.path == "/v1/users/me/avatar/upload")
        #expect(sut.method == .post)
        #expect(sut.requiresAuthentication)
        let body = try JSONSerialization.jsonObject(with: #require(sut.body)) as? [String: Any]
        #expect(body?["contentType"] as? String == "image/jpeg")
        #expect(body?["contentLength"] as? Int == 1234)
    }

    @Test func givenConfirmAvatar_thenPutsAuthenticatedWithKey() throws {
        let sut = UserEndpoint.confirmAvatar(key: "avatars/u1/abc.jpg")

        #expect(sut.path == "/v1/users/me/avatar")
        #expect(sut.method == .put)
        #expect(sut.requiresAuthentication)
        #expect(try Self.json(sut) == ["key": "avatars/u1/abc.jpg"])
    }

    @Test func givenRemoveAvatar_thenDeletesAuthenticatedWithoutBody() {
        let sut = UserEndpoint.removeAvatar

        #expect(sut.path == "/v1/users/me/avatar")
        #expect(sut.method == .delete)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenSessions_thenGetsAndRequiresAuthentication() {
        let sut = UserEndpoint.sessions

        #expect(sut.path == "/v1/users/me/sessions")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenLogOutSession_thenPostsToItsIdAuthenticated() {
        let sut = UserEndpoint.logOutSession(id: "7b1f6c1e")

        #expect(sut.path == "/v1/users/me/sessions/7b1f6c1e/log-out")
        #expect(sut.method == .post)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenLogOutOtherSessions_thenPostsAuthenticated() {
        let sut = UserEndpoint.logOutOtherSessions

        #expect(sut.path == "/v1/users/me/sessions/log-out-others")
        #expect(sut.method == .post)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenChangePassword_thenPostsAuthenticatedWithBothPasswords() throws {
        let sut = UserEndpoint.changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1"))

        #expect(sut.path == "/v1/users/me/password")
        #expect(sut.method == .post)
        #expect(sut.requiresAuthentication)
        #expect(try Self.json(sut) == ["currentPassword": "old-secret", "newPassword": "new-secret1"])
    }

    @Test func givenDeleteUser_thenPostsAuthenticatedWithCurrentPassword() throws {
        let sut = UserEndpoint.deleteUser(currentPassword: "old-secret")

        #expect(sut.path == "/v1/users/me/delete")
        #expect(sut.method == .post)
        #expect(sut.requiresAuthentication)
        #expect(try Self.json(sut) == ["currentPassword": "old-secret"])
    }

    @Test func givenRequestEmailChange_thenPostsAuthenticatedWithEmailAndPassword() throws {
        let sut = UserEndpoint.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")

        #expect(sut.path == "/v1/users/me/email")
        #expect(sut.method == .post)
        #expect(sut.requiresAuthentication)
        #expect(try Self.json(sut) == ["newEmail": "new@example.com", "currentPassword": "old-secret"])
    }

    @Test func givenConfirmEmailChange_thenPostsAuthenticatedWithCode() throws {
        let code = try #require(VerificationCode("482971"))
        let sut = UserEndpoint.confirmEmailChange(code: code)

        #expect(sut.path == "/v1/users/me/email/verify")
        #expect(sut.method == .post)
        #expect(sut.requiresAuthentication)
        #expect(try Self.json(sut) == ["code": "482971"])
    }

    @Test func givenResendEmailChange_thenPostsAuthenticatedWithoutBody() {
        let sut = UserEndpoint.resendEmailChange

        #expect(sut.path == "/v1/users/me/email/resend")
        #expect(sut.method == .post)
        #expect(sut.requiresAuthentication)
        #expect(sut.body == nil)
    }

    @Test func givenPasskeys_thenGetsTheListAuthenticated() {
        let sut = UserEndpoint.passkeys

        #expect(sut.path == "/v1/users/me/passkeys")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.headers.isEmpty)
        #expect(sut.requiresAuthentication)
    }
}

private extension UserEndpointTests {
    static func json(_ endpoint: UserEndpoint) throws -> [String: String] {
        let body = try #require(endpoint.body)
        return try JSONDecoder().decode([String: String].self, from: body)
    }
}
