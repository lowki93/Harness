import Foundation
import Testing
@testable import Harness

struct EventNetworkServiceTests {
    enum ProfileEvents {
        private static let ada = #"data: {"email":"ada@example.com","username":"ada","fullName":"Ada Lovelace","avatarUrl":"https://cdn.example.com/avatars/ada.jpg"}"#

        @Test static func givenProfileEvents_whenProfileEvents_thenYieldsEachProfile() async throws {
            let renamed = #"data: {"email":"ada@example.com","username":null,"fullName":null,"avatarUrl":null}"#
            let client = APIClientMock(result: .success(Data()), lines: ["event: profile", ada, ": ping", "event: profile", renamed])
            let sut = DefaultEventNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            var received: [ProfileStreamEvent] = []
            for try await event in events { received.append(event) }
            #expect(received == [.profile(.fixture()), .profile(Profile(email: "ada@example.com"))])
            #expect(await client.endpoints as? [EventEndpoint] == [.profileEvents])
        }

        @Test static func givenOtherEventName_whenProfileEvents_thenIgnoresIt() async throws {
            let client = APIClientMock(result: .success(Data()), lines: ["event: other", ada, "event: profile", ada])
            let sut = DefaultEventNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            var received: [ProfileStreamEvent] = []
            for try await event in events { received.append(event) }
            #expect(received == [.profile(.fixture())])
        }

        /// AC1, AC5: a payload-less `notifications` event is a signal; it never ends the stream.
        @Test static func givenNotificationsEvents_whenProfileEvents_thenYieldsSignalsBetweenProfilesAndKeepsGoing() async throws {
            let client = APIClientMock(result: .success(Data()), lines: ["event: profile", ada, "event: notifications", "data: {}", "event: notifications", "data: {}", "event: profile", ada])
            let sut = DefaultEventNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            var received: [ProfileStreamEvent] = []
            for try await event in events { received.append(event) }
            #expect(received == [.profile(.fixture()), .notificationsChanged, .notificationsChanged, .profile(.fixture())])
        }

        @Test static func givenUndecodableData_whenProfileEvents_thenStreamFailsUnexpected() async throws {
            let client = APIClientMock(result: .success(Data()), lines: ["event: profile", "data: nope"])
            let sut = DefaultEventNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            await #expect(throws: AuthError.unexpected) {
                for try await _ in events {}
            }
        }

        @Test static func givenSessionExpired_whenProfileEvents_thenThrowsSessionExpired() async {
            let client = APIClientMock(result: .failure(.httpStatus(401, code: "session_expired")))
            let sut = DefaultEventNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.profileEvents() }
        }

        @Test static func givenOtherUnauthorized_whenProfileEvents_thenThrowsSignedOut() async {
            let client = APIClientMock(result: .failure(.httpStatus(401, code: "unauthenticated")))
            let sut = DefaultEventNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: AuthError.signedOut) { _ = try await sut.profileEvents() }
        }

        @Test static func givenTransportError_whenProfileEvents_thenThrowsTransport() async {
            let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
            let sut = DefaultEventNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: AuthError.transport) { _ = try await sut.profileEvents() }
        }

        @Test static func givenConnectionLostMidStream_whenIterating_thenStreamFailsTransport() async throws {
            let client = APIClientMock(result: .success(Data()), lines: ["event: profile", ada], linesError: URLError(.networkConnectionLost))
            let sut = DefaultEventNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            await #expect(throws: AuthError.transport) {
                for try await _ in events {}
            }
        }
    }
}
