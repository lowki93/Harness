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

    @Test func givenMalformedBody_whenMe_thenDecodingErrorPropagates() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: DecodingError.self) {
            _ = try await sut.me()
        }
    }

    @Test func givenAPIError_whenMe_thenPropagatesIt() async {
        let client = APIClientMock(result: .failure(.httpStatus(401, code: "session_expired")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: APIError.httpStatus(401, code: "session_expired")) {
            _ = try await sut.me()
        }
    }
}
