import Foundation
import Testing
@testable import Harness

struct AuthEndpointTests {

    @Test func givenSignUp_thenPostsCredentialsToV1() throws {
        let sut = AuthEndpoint.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

        #expect(sut.path == "/v1/auth/sign-up")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["email": "a@b.co", "password": "secret123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenLogIn_thenPostsCredentialsToV1() throws {
        let sut = AuthEndpoint.logIn(email: .fixture("a@b.co"), password: "secret123")

        #expect(sut.path == "/v1/auth/log-in")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["email": "a@b.co", "password": "secret123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenVerify_thenPostsTokenAndCodeToV1WithoutAuthentication() throws {
        let sut = AuthEndpoint.verify(token: "vt_abc123", code: try #require(VerificationCode("482971")))

        #expect(sut.path == "/v1/auth/verify")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["verificationToken": "vt_abc123", "code": "482971"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenResendVerification_thenPostsTheTokenToV1WithoutAuthentication() throws {
        let sut = AuthEndpoint.resendVerification(token: "vt_abc123")

        #expect(sut.path == "/v1/auth/verification/resend")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["verificationToken": "vt_abc123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenRequestPasswordReset_thenPostsTheEmailToV1WithoutAuthentication() throws {
        let sut = AuthEndpoint.requestPasswordReset(email: .fixture("a@b.co"))

        #expect(sut.path == "/v1/auth/password-reset")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["email": "a@b.co"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenConfirmPasswordReset_thenPostsTokenCodeAndPasswordToV1WithoutAuthentication() throws {
        let sut = AuthEndpoint.confirmPasswordReset(
            token: "rt_abc123",
            code: try #require(VerificationCode("482971")),
            newPassword: .fixture("secret123")
        )

        #expect(sut.path == "/v1/auth/password-reset/confirm")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["resetToken": "rt_abc123", "code": "482971", "newPassword": "secret123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenLogOut_thenPostsAndRequiresAuthentication() {
        let sut = AuthEndpoint.logOut

        #expect(sut.path == "/v1/auth/log-out")
        #expect(sut.method == .post)
        #expect(sut.body == nil)
        #expect(sut.headers.isEmpty)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenSendSecondFactorEmailCode_thenPostsTheTokenWithoutAuthentication() throws {
        let sut = AuthEndpoint.sendSecondFactorEmailCode(token: "sf_abc123")

        #expect(sut.path == "/v1/auth/second-factor/email-code")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["secondFactorToken": "sf_abc123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenVerifySecondFactorEmailCode_thenPostsTokenAndCodeWithoutAuthentication() throws {
        let sut = AuthEndpoint.verifySecondFactorEmailCode(token: "sf_abc123", code: try #require(VerificationCode("482971")))

        #expect(sut.path == "/v1/auth/second-factor/email-code/verify")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["secondFactorToken": "sf_abc123", "code": "482971"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenHandoff_thenPostsTokenAndHandoffCodeWithoutAuthentication() throws {
        let sut = AuthEndpoint.handoff(token: "sf_abc123", handoffCode: "hc_abc123")

        #expect(sut.path == "/v1/auth/second-factor/handoff")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["secondFactorToken": "sf_abc123", "handoffCode": "hc_abc123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenPasskeyOptions_thenPostsTheTokenWithoutAuthentication() throws {
        let sut = AuthEndpoint.passkeyOptions(token: "sf_abc123")

        #expect(sut.path == "/v1/auth/second-factor/passkey/options")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["secondFactorToken": "sf_abc123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }
}

private extension AuthEndpointTests {
    static func json(_ endpoint: AuthEndpoint) throws -> [String: String] {
        let body = try #require(endpoint.body)
        return try JSONDecoder().decode([String: String].self, from: body)
    }
}
