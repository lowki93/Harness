import Foundation
import Testing
@testable import Harness

struct AuthNetworkServiceTests {
    @Test func givenSessionFixture_whenSignUp_thenReturnsSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let session = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

        #expect(session == Session(token: "tok_abc123", email: "ada@example.com"))
        #expect(await client.endpoints as? [AuthEndpoint] == [.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))])
    }

    @Test func givenSessionFixture_whenLogIn_thenReturnsSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let session = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

        #expect(session.token == "tok_abc123")
        #expect(await client.endpoints as? [AuthEndpoint] == [.logIn(email: .fixture("a@b.co"), password: "secret123")])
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
        let client = APIClientMock(result: .success(Data("{}".utf8)))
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
}
