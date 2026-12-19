import Foundation
import Testing
@testable import Harness

struct AuthNetworkServiceTests {
    @Test func givenVerificationRequiredFixture_whenSignUp_thenReturnsThePendingVerificationAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("verification-required")), statusCode: 201)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let pending = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

        #expect(pending == PendingVerification(email: "ada@example.com", token: "vt_abc123"))
        #expect(await client.endpoints as? [AuthEndpoint] == [.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))])
    }

    @Test func givenSessionFixtureWith200_whenLogIn_thenReturnsTheSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")), statusCode: 200)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let result = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

        #expect(result == .session(Session(token: "tok_abc123", email: "ada@example.com")))
        #expect(await client.endpoints as? [AuthEndpoint] == [.logIn(email: .fixture("a@b.co"), password: "secret123")])
    }

    @Test func givenVerificationRequiredFixtureWith202_whenLogIn_thenReturnsVerificationRequired() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("verification-required")), statusCode: 202)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let result = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

        #expect(result == .verificationRequired(PendingVerification(email: "ada@example.com", token: "vt_abc123")))
    }

    @Test func givenSessionBodyWith202_whenLogIn_thenThrowsUnexpected() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")), statusCode: 202)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) {
            _ = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")
        }
    }

    @Test func givenSessionFixture_whenVerify_thenReturnsTheSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())
        let code = try #require(VerificationCode("482971"))

        let session = try await sut.verify(token: "vt_abc123", code: code)

        #expect(session == Session(token: "tok_abc123", email: "ada@example.com"))
        #expect(await client.endpoints as? [AuthEndpoint] == [.verify(token: "vt_abc123", code: code)])
    }

    @Test(arguments: [
        (400, "incorrect_code", AuthError.incorrectCode),
        (400, "code_expired", AuthError.codeExpired),
        (400, "invalid_input", AuthError.invalidInput),
        (401, "unauthenticated", AuthError.signedOut),
        (429, "too_many_attempts", AuthError.tooManyAttempts),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenVerify_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async throws {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) {
            _ = try await sut.verify(token: "vt_abc123", code: try #require(VerificationCode("482971")))
        }
    }

    @Test(arguments: [
        ("error-incorrect-code", AuthError.incorrectCode),
        ("error-code-expired", AuthError.codeExpired),
    ] as [(String, AuthError)])
    func givenErrorFixture_whenVerify_thenMapsItsCode(fixture: String, expected: AuthError) async throws {
        let code = try JSONDecoder().decode(ErrorAPIModel.self, from: Fixture.data(fixture)).code
        let client = APIClientMock(result: .failure(.httpStatus(400, code: code)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) {
            _ = try await sut.verify(token: "vt_abc123", code: try #require(VerificationCode("482971")))
        }
    }

    @Test func givenTransportFailure_whenVerify_thenThrowsTransport() async throws {
        let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) {
            _ = try await sut.verify(token: "vt_abc123", code: try #require(VerificationCode("482971")))
        }
    }

    @Test func givenPasswordResetFixture_whenRequestPasswordReset_thenReturnsTheTokenAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("password-reset")), statusCode: 202)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let token = try await sut.requestPasswordReset(email: .fixture("a@b.co"))

        #expect(token == "rt_abc123")
        #expect(await client.endpoints as? [AuthEndpoint] == [.requestPasswordReset(email: .fixture("a@b.co"))])
    }

    @Test(arguments: [
        (400, "invalid_input", AuthError.invalidInput),
        (429, "too_many_attempts", AuthError.tooManyAttempts),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenRequestPasswordReset_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) {
            _ = try await sut.requestPasswordReset(email: .fixture("a@b.co"))
        }
    }

    @Test func givenTransportFailure_whenRequestPasswordReset_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) {
            _ = try await sut.requestPasswordReset(email: .fixture("a@b.co"))
        }
    }

    @Test func givenSessionFixture_whenConfirmPasswordReset_thenReturnsTheSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())
        let code = try #require(VerificationCode("482971"))

        let result = try await sut.confirmPasswordReset(token: "rt_abc123", code: code, newPassword: .fixture("secret123"))

        #expect(result == .session(Session(token: "tok_abc123", email: "ada@example.com")))
        #expect(await client.endpoints as? [AuthEndpoint] == [.confirmPasswordReset(token: "rt_abc123", code: code, newPassword: .fixture("secret123"))])
    }

    @Test(arguments: [
        (400, "incorrect_code", AuthError.incorrectCode),
        (400, "code_expired", AuthError.codeExpired),
        (400, "invalid_input", AuthError.invalidInput),
        (429, "too_many_attempts", AuthError.tooManyAttempts),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenConfirmPasswordReset_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async throws {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) {
            _ = try await sut.confirmPasswordReset(token: "rt_abc123", code: try #require(VerificationCode("482971")), newPassword: .fixture("secret123"))
        }
    }

    @Test func givenNoContent_whenResendVerification_thenSendsTheEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.resendVerification(token: "vt_abc123")

        #expect(await client.endpoints as? [AuthEndpoint] == [.resendVerification(token: "vt_abc123")])
    }

    @Test(arguments: [
        (401, "unauthenticated", AuthError.signedOut),
        (429, "too_many_attempts", AuthError.tooManyAttempts),
        (400, "invalid_input", AuthError.invalidInput),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenResendVerification_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) {
            try await sut.resendVerification(token: "vt_abc123")
        }
    }

    @Test func givenTransportFailure_whenResendVerification_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.timedOut))))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) {
            try await sut.resendVerification(token: "vt_abc123")
        }
    }

    @Test func givenNoContent_whenLogOut_thenSendsLogOutEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.logOut()

        #expect(await client.endpoints as? [AuthEndpoint] == [.logOut])
    }

    @Test(arguments: [
        (400, "invalid_input", AuthError.invalidInput),
        (409, "email_taken", AuthError.emailTaken),
        (429, "too_many_attempts", AuthError.tooManyAttempts),
        (401, "unauthenticated", AuthError.invalidCredentials),
        (401, "session_expired", AuthError.sessionExpired),
        (400, "teapot", AuthError.unexpected),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenSignUp_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) {
            _ = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))
        }
    }

    @Test func givenWrongCredentials_whenLogIn_thenThrowsInvalidCredentials() async {
        let client = APIClientMock(result: .failure(.httpStatus(401, code: "unauthenticated")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.invalidCredentials) {
            _ = try await sut.logIn(email: .fixture("a@b.co"), password: "x")
        }
    }

    @Test func givenTransportFailure_whenSignUp_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) {
            _ = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))
        }
    }

    @Test func givenInvalidResponse_whenSignUp_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .failure(.invalidResponse))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) {
            _ = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))
        }
    }

    @Test func givenMalformedBody_whenLogIn_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)), statusCode: 200)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) {
            _ = try await sut.logIn(email: .fixture("a@b.co"), password: "x")
        }
    }

    @Test func givenTransportFailure_whenLogOut_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.timedOut))))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) {
            try await sut.logOut()
        }
    }

    @Test func givenSecondFactorRequiredFixtureWith202_whenLogIn_thenReturnsSecondFactorRequired() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("second-factor-required")), statusCode: 202)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let result = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

        #expect(result == .secondFactorRequired(PendingSecondFactor(token: "sf_abc123")))
    }

    @Test func givenNoContent_whenConfirmPasswordReset_thenReturnsPasswordChanged() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let result = try await sut.confirmPasswordReset(token: "rt_abc123", code: try #require(VerificationCode("482971")), newPassword: .fixture("secret123"))

        #expect(result == .passwordChanged)
    }

    @Test func givenNoContent_whenSendSecondFactorEmailCode_thenSendsTheEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.sendSecondFactorEmailCode(token: "sf_abc123")

        #expect(await client.endpoints as? [AuthEndpoint] == [.sendSecondFactorEmailCode(token: "sf_abc123")])
    }

    @Test func givenOk_whenCheckSecondFactor_thenSendsPasskeyOptionsAndIgnoresTheBody() async throws {
        let client = APIClientMock(result: .success(Data("{\"challenge\":\"x\"}".utf8)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.checkSecondFactor(token: "sf_abc123")

        #expect(await client.endpoints as? [AuthEndpoint] == [.passkeyOptions(token: "sf_abc123")])
    }

    @Test func givenExpiredStep_whenCheckSecondFactor_thenThrowsCodeExpired() async {
        let client = APIClientMock(result: .failure(.httpStatus(400, code: "code_expired")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.codeExpired) { try await sut.checkSecondFactor(token: "sf_abc123") }
    }

    @Test func givenSessionFixture_whenVerifySecondFactorEmailCode_thenReturnsTheSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())
        let code = try #require(VerificationCode("482971"))

        let session = try await sut.verifySecondFactorEmailCode(token: "sf_abc123", code: code)

        #expect(session == Session(token: "tok_abc123", email: "ada@example.com"))
        #expect(await client.endpoints as? [AuthEndpoint] == [.verifySecondFactorEmailCode(token: "sf_abc123", code: code)])
    }

    @Test func givenSessionFixture_whenExchangeHandoff_thenReturnsTheSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let session = try await sut.exchangeHandoff(token: "sf_abc123", handoffCode: "hc_abc123")

        #expect(session == Session(token: "tok_abc123", email: "ada@example.com"))
        #expect(await client.endpoints as? [AuthEndpoint] == [.handoff(token: "sf_abc123", handoffCode: "hc_abc123")])
    }

    @Test(arguments: [
        (400, "incorrect_code", AuthError.incorrectCode),
        (400, "code_expired", AuthError.codeExpired),
        (400, "passkey_rejected", AuthError.passkeyRejected),
        (429, "too_many_attempts", AuthError.tooManyAttempts),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenSecondFactorCall_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async throws {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) {
            _ = try await sut.exchangeHandoff(token: "sf_abc123", handoffCode: "hc_abc123")
        }
        await #expect(throws: expected) {
            _ = try await sut.verifySecondFactorEmailCode(token: "sf_abc123", code: try #require(VerificationCode("482971")))
        }
        await #expect(throws: expected) {
            try await sut.sendSecondFactorEmailCode(token: "sf_abc123")
        }
    }

    @Test func givenPasskeyRejectedFixture_whenMapped_thenPasskeyRejected() throws {
        let body = try JSONDecoder().decode(ErrorAPIModel.self, from: Fixture.data("error-passkey-rejected"))

        #expect(AuthError(.httpStatus(400, code: body.code)) == .passkeyRejected)
    }
}
