import Foundation
import Testing
@testable import Harness

struct StravaNetworkServiceTests {
    @Test(arguments: [
        ("strava-status-unavailable", StravaStatus.unavailable),
        ("strava-status-connected", .connected),
    ] as [(String, StravaStatus)])
    func givenStatusFixture_whenStatus_thenReturnsItFromTheStatusEndpoint(fixture: String, expected: StravaStatus) async throws {
        let client = APIClientMock(result: .success(try Fixture.data(fixture)))
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        let status = try await sut.status()

        #expect(status == expected)
        #expect(await client.endpoints as? [StravaEndpoint] == [.status])
    }

    @Test func givenDisconnectedFixture_whenStatus_thenCarriesTheAuthorizeUrl() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("strava-status-disconnected")))
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        guard case .disconnected(let url) = try await sut.status() else {
            Issue.record("expected a disconnected status")
            return
        }

        #expect(url.host == "www.strava.com")
        #expect(url.path == "/oauth/mobile/authorize")
    }

    @Test func givenMalformedBody_whenStatus_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data(#"{"status":"paused"}"#.utf8)))
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) { _ = try await sut.status() }
    }

    @Test func givenNoContent_whenConnect_thenPostsTheCodeAndScope() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.connect(code: "c1", scope: "s1")

        #expect(await client.endpoints as? [StravaEndpoint] == [.connect(code: "c1", scope: "s1")])
    }

    @Test func givenNoContent_whenDisconnect_thenDeletesTheConnection() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.disconnect()

        #expect(await client.endpoints as? [StravaEndpoint] == [.disconnect])
    }

    @Test(arguments: [
        (400, "strava_scope_missing", AuthError.stravaScopeMissing),
        (409, "strava_not_connected", .stravaNotConnected),
        (409, "strava_connection_ended", .stravaConnectionEnded),
        (503, "strava_unavailable", .stravaUnavailable),
        (400, "invalid_input", .invalidInput),
        (401, "session_expired", .sessionExpired),
        (401, "unauthenticated", .signedOut),
        (500, nil, .unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenStatus_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) { _ = try await sut.status() }
    }

    @Test(arguments: [
        ("error-strava-scope-missing", 400, AuthError.stravaScopeMissing),
        ("error-strava-unavailable", 503, .stravaUnavailable),
        ("error-strava-connection-ended", 409, .stravaConnectionEnded),
        ("error-strava-not-connected", 409, .stravaNotConnected),
    ] as [(String, Int, AuthError)])
    func givenErrorFixture_whenConnect_thenMapsItsCode(fixture: String, status: Int, expected: AuthError) async throws {
        let code = try JSONDecoder().decode([String: String].self, from: Fixture.data(fixture))["code"]
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) { try await sut.connect(code: "c1", scope: "s1") }
    }

    @Test func givenStravaUnavailable_whenDisconnect_thenThrowsStravaUnavailable() async {
        let client = APIClientMock(result: .failure(.httpStatus(503, code: "strava_unavailable")))
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.stravaUnavailable) { try await sut.disconnect() }
    }

    @Test func givenNoNetwork_whenStatus_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
        let sut = DefaultStravaNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) { _ = try await sut.status() }
    }
}
