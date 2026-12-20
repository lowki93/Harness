import Foundation
import Testing
@testable import Harness

struct PasskeyNetworkServiceTests {
    @Test func givenPasskeysFixture_whenTwoFactorStatus_thenCountsThemFromThePasskeysRoute() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("passkeys")))
        let sut = DefaultPasskeyNetworkService(apiClient: client, decoder: JSONDecoder())

        let status = try await sut.twoFactorStatus()

        #expect(status == TwoFactorStatus(passkeyCount: 2))
        #expect(await client.endpoints as? [PasskeyEndpoint] == [.passkeys])
    }

    @Test func givenMalformedBody_whenTwoFactorStatus_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultPasskeyNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) { _ = try await sut.twoFactorStatus() }
    }

    @Test(arguments: [
        (401, "unauthenticated", AuthError.signedOut),
        (401, "session_expired", AuthError.sessionExpired),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenTwoFactorStatus_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultPasskeyNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) { _ = try await sut.twoFactorStatus() }
    }
}
