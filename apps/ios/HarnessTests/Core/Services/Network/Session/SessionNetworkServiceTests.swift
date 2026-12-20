import Foundation
import Testing
@testable import Harness

struct SessionNetworkServiceTests {
    @Test func givenSessionsFixture_whenSessions_thenReturnsDevicesFromTheSessionsRoute() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("sessions")))
        let sut = DefaultSessionNetworkService(apiClient: client, decoder: JSONDecoder())

        let devices = try await sut.sessions()

        #expect(devices.map(\.isCurrent) == [true, false])
        #expect(devices.map(\.label) == ["Harness app on iPhone", nil])
        #expect(await client.endpoints as? [SessionEndpoint] == [.sessions])
    }

    @Test func givenMalformedBody_whenSessions_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultSessionNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) { _ = try await sut.sessions() }
    }

    @Test func givenNoContent_whenLogOutSession_thenSucceedsAndSendsItsEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultSessionNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.logOutSession(id: "abc")

        #expect(await client.endpoints as? [SessionEndpoint] == [.logOutSession(id: "abc")])
    }

    @Test func givenNoContent_whenLogOutOtherSessions_thenSucceedsAndSendsItsEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultSessionNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.logOutOtherSessions()

        #expect(await client.endpoints as? [SessionEndpoint] == [.logOutOtherSessions])
    }

    @Test(arguments: [
        (401, "session_expired", AuthError.sessionExpired),
        (401, "unauthenticated", AuthError.signedOut),
        (401, nil, AuthError.signedOut),
        (429, "too_many_attempts", AuthError.tooManyAttempts),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenSessionCalls_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultSessionNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) { _ = try await sut.sessions() }
        await #expect(throws: expected) { try await sut.logOutSession(id: "abc") }
        await #expect(throws: expected) { try await sut.logOutOtherSessions() }
    }

    @Test func givenTransportFailure_whenLogOutOtherSessions_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
        let sut = DefaultSessionNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) { try await sut.logOutOtherSessions() }
    }
}
