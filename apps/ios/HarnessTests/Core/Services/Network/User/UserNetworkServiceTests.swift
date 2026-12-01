import Foundation
import Testing
@testable import Harness

struct UserNetworkServiceTests {
    @Test func givenMeFixture_whenMe_thenReturnsUser() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("me")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        let user = try await sut.me()

        #expect(user == User(email: "ada@example.com"))
        #expect(await client.endpoints as? [UserEndpoint] == [.me])
    }

    @Test func givenMalformedBody_whenMe_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) {
            _ = try await sut.me()
        }
    }

    @Test(arguments: [
        (401, "session_expired", AuthError.sessionExpired),
        (401, "unauthenticated", AuthError.signedOut),
        (401, nil, AuthError.signedOut),
        (429, "too_many_attempts", AuthError.tooManyAttempts),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenMe_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) {
            _ = try await sut.me()
        }
    }

    @Test func givenTransportFailure_whenMe_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) {
            _ = try await sut.me()
        }
    }
}
