import Foundation
import Testing
@testable import Harness

struct AuthNetworkServiceTests {
    @Test func givenSessionFixture_whenSignUp_thenReturnsSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let session = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

        #expect(session == Session(token: "tok_abc123", email: "ada@example.com"))
        #expect(await client.endpoints == [.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))])
    }

    @Test func givenSessionFixture_whenLogIn_thenReturnsSessionAndSendsEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("session")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let session = try await sut.logIn(email: .fixture("a@b.co"), password: .fixture("secret123"))

        #expect(session.token == "tok_abc123")
        #expect(await client.endpoints == [.logIn(email: .fixture("a@b.co"), password: .fixture("secret123"))])
    }

    @Test func givenNoContent_whenLogOut_thenSendsLogOutEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.logOut()

        #expect(await client.endpoints == [.logOut])
    }

    @Test func givenMeFixture_whenMe_thenReturnsUser() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("me")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        let user = try await sut.me()

        #expect(user == User(email: "ada@example.com"))
        #expect(await client.endpoints == [.me])
    }

    @Test func givenAPIError_whenLogIn_thenPropagatesIt() async {
        let client = APIClientMock(result: .failure(.httpStatus(401, code: "unauthenticated")))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: APIError.httpStatus(401, code: "unauthenticated")) {
            _ = try await sut.logIn(email: .fixture("a@b.co"), password: .fixture("x"))
        }
    }

    @Test func givenMalformedBody_whenMe_thenDecodingErrorPropagates() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultAuthNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: DecodingError.self) {
            _ = try await sut.me()
        }
    }
}
