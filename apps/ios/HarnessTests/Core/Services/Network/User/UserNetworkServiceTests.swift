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

    @Test func givenMeFixture_whenProfile_thenReturnsFullProfileFromTheMeRoute() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("me")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        let profile = try await sut.profile()

        #expect(profile == .fixture())
        #expect(await client.endpoints as? [UserEndpoint] == [.me])
    }

    @Test func givenMeFixture_whenUpdateProfile_thenSendsEndpointAndReturnsSavedProfile() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("me")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())
        let username = Username("ada")
        let fullName = FullName("Ada Lovelace")

        let profile = try await sut.updateProfile(username: username, fullName: fullName)

        #expect(profile == .fixture())
        #expect(await client.endpoints as? [UserEndpoint] == [.updateProfile(username: username, fullName: fullName)])
    }

    @Test func givenUsernameTakenFixture_whenUpdateProfile_thenThrowsUsernameTaken() async throws {
        let code = try JSONDecoder().decode([String: String].self, from: Fixture.data("error-username-taken"))["code"]
        let client = APIClientMock(result: .failure(.httpStatus(409, code: code)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.usernameTaken) {
            _ = try await sut.updateProfile(username: Username("ada"), fullName: nil)
        }
    }

    @Test func givenUploadFixture_whenRequestAvatarUpload_thenSendsJpegLengthAndReturnsTarget() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("avatar-upload")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        let upload = try await sut.requestAvatarUpload(contentLength: 2048)

        #expect(upload.key == "avatars/u1/abc.jpg")
        #expect(upload.uploadURL.host() == "r2.example.com")
        #expect(await client.endpoints as? [UserEndpoint] == [.requestAvatarUpload(contentType: "image/jpeg", contentLength: 2048)])
    }

    @Test func givenMeFixture_whenConfirmAvatar_thenSendsKeyAndReturnsProfile() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("me")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        let profile = try await sut.confirmAvatar(key: "avatars/u1/abc.jpg")

        #expect(profile == .fixture())
        #expect(await client.endpoints as? [UserEndpoint] == [.confirmAvatar(key: "avatars/u1/abc.jpg")])
    }

    @Test func givenNoContent_whenRemoveAvatar_thenSendsDelete() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.removeAvatar()

        #expect(await client.endpoints as? [UserEndpoint] == [.removeAvatar])
    }

    @Test(arguments: [
        ("error-avatar-not-uploaded", 400, AuthError.avatarNotUploaded),
        ("error-storage-unavailable", 503, AuthError.storageUnavailable),
        ("error-too-many-attempts", 429, AuthError.tooManyAttempts),
    ] as [(String, Int, AuthError)])
    func givenAvatarFailureFixture_whenAvatarCalls_thenMapsToAuthError(fixture: String, status: Int, expected: AuthError) async throws {
        let code = try JSONDecoder().decode([String: String].self, from: Fixture.data(fixture))["code"]
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) { _ = try await sut.requestAvatarUpload(contentLength: 1) }
        await #expect(throws: expected) { _ = try await sut.confirmAvatar(key: "k") }
        await #expect(throws: expected) { try await sut.removeAvatar() }
    }

    @Test func givenExpiredSession_whenRemoveAvatar_thenThrowsSessionExpired() async {
        let client = APIClientMock(result: .failure(.httpStatus(401, code: "session_expired")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.sessionExpired) { try await sut.removeAvatar() }
    }

    @Test(arguments: [
        (401, "session_expired", AuthError.sessionExpired),
        (401, nil, AuthError.signedOut),
        (400, "invalid_input", AuthError.invalidInput),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenProfileCalls_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) { _ = try await sut.profile() }
        await #expect(throws: expected) { _ = try await sut.updateProfile(username: nil, fullName: nil) }
    }

    @Test func givenMalformedBody_whenProfile_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) { _ = try await sut.profile() }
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

    /// The four account calls, so each mapping is checked on every one of them.
    enum Action: CaseIterable {
        case changePassword, requestEmailChange, confirmEmailChange, resendEmailChange, deleteUser

        var endpoint: UserEndpoint {
            switch self {
            case .changePassword: .changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1"))
            case .requestEmailChange: .requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")
            case .confirmEmailChange: .confirmEmailChange(code: VerificationCode("482971")!)
            case .resendEmailChange: .resendEmailChange
            case .deleteUser: .deleteUser(currentPassword: "old-secret")
            }
        }

        func run(_ sut: DefaultUserNetworkService) async throws(AuthError) {
            switch self {
            case .changePassword: try await sut.changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1"))
            case .requestEmailChange: try await sut.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")
            case .confirmEmailChange: _ = try await sut.confirmEmailChange(code: VerificationCode("482971")!)
            case .resendEmailChange: try await sut.resendEmailChange()
            case .deleteUser: try await sut.deleteUser(currentPassword: "old-secret")
            }
        }
    }

    @Test(arguments: [Action.changePassword, .requestEmailChange, .resendEmailChange, .deleteUser])
    func givenNoContent_whenAccountCall_thenSucceedsAndSendsItsEndpoint(action: Action) async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        try await action.run(sut)

        #expect(await client.endpoints as? [UserEndpoint] == [action.endpoint])
    }

    @Test func givenSessionsFixture_whenSessions_thenReturnsDevicesFromTheSessionsRoute() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("sessions")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        let devices = try await sut.sessions()

        #expect(devices.map(\.isCurrent) == [true, false])
        #expect(devices.map(\.label) == ["Harness app on iPhone", nil])
        #expect(await client.endpoints as? [UserEndpoint] == [.sessions])
    }

    @Test func givenMalformedBody_whenSessions_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) { _ = try await sut.sessions() }
    }

    @Test func givenNoContent_whenLogOutSession_thenSucceedsAndSendsItsEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.logOutSession(id: "abc")

        #expect(await client.endpoints as? [UserEndpoint] == [.logOutSession(id: "abc")])
    }

    @Test func givenNoContent_whenLogOutOtherSessions_thenSucceedsAndSendsItsEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.logOutOtherSessions()

        #expect(await client.endpoints as? [UserEndpoint] == [.logOutOtherSessions])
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
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) { _ = try await sut.sessions() }
        await #expect(throws: expected) { try await sut.logOutSession(id: "abc") }
        await #expect(throws: expected) { try await sut.logOutOtherSessions() }
    }

    @Test func givenTransportFailure_whenLogOutOtherSessions_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) { try await sut.logOutOtherSessions() }
    }

    @Test func givenNewEmailBody_whenConfirmEmailChange_thenReturnsUserWithTheNewEmail() async throws {
        let client = APIClientMock(result: .success(Data(#"{"email":"new@example.com"}"#.utf8)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        let user = try await sut.confirmEmailChange(code: try #require(VerificationCode("482971")))

        #expect(user == User(email: "new@example.com"))
        #expect(await client.endpoints as? [UserEndpoint] == [Action.confirmEmailChange.endpoint])
    }

    @Test func givenMalformedBody_whenConfirmEmailChange_thenThrowsUnexpected() async throws {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) {
            _ = try await sut.confirmEmailChange(code: try #require(VerificationCode("482971")))
        }
    }

    @Test(arguments: [
        (403, "error-incorrect-password", AuthError.incorrectPassword),
        (400, "error-email-unchanged", .emailUnchanged),
        (409, "error-email-taken", .emailTaken),
        (400, "error-incorrect-code", .incorrectCode),
        (400, "error-code-expired", .codeExpired),
        (429, "error-too-many-attempts", .tooManyAttempts),
        (401, "error-session-expired", .sessionExpired),
        (401, "error-unauthenticated", .signedOut),
        (400, "error-invalid-input", .invalidInput),
    ] as [(Int, String, AuthError)])
    func givenErrorFixture_whenAnyAccountCall_thenMapsItsCode(status: Int, fixture: String, expected: AuthError) async throws {
        let code = try JSONDecoder().decode(ErrorAPIModel.self, from: Fixture.data(fixture)).code
        for action in Action.allCases {
            let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: expected) { try await action.run(sut) }
        }
    }

    @Test func givenUnknownFailure_whenAnyAccountCall_thenThrowsUnexpected() async {
        for action in Action.allCases {
            let client = APIClientMock(result: .failure(.httpStatus(500, code: nil)))
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: AuthError.unexpected) { try await action.run(sut) }
        }
    }

    @Test func givenTransportFailure_whenAnyAccountCall_thenThrowsTransport() async {
        for action in Action.allCases {
            let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: AuthError.transport) { try await action.run(sut) }
        }
    }

    enum ProfileEvents {
        private static let ada = #"data: {"email":"ada@example.com","username":"ada","fullName":"Ada Lovelace","avatarUrl":"https://cdn.example.com/avatars/ada.jpg"}"#

        @Test static func givenProfileEvents_whenProfileEvents_thenYieldsEachProfile() async throws {
            let renamed = #"data: {"email":"ada@example.com","username":null,"fullName":null,"avatarUrl":null}"#
            let client = APIClientMock(result: .success(Data()), lines: ["event: profile", ada, ": ping", "event: profile", renamed])
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            var received: [ProfileStreamEvent] = []
            for try await event in events { received.append(event) }
            #expect(received == [.profile(.fixture()), .profile(Profile(email: "ada@example.com"))])
            #expect(await client.endpoints as? [UserEndpoint] == [.events])
        }

        @Test static func givenOtherEventName_whenProfileEvents_thenIgnoresIt() async throws {
            let client = APIClientMock(result: .success(Data()), lines: ["event: other", ada, "event: profile", ada])
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            var received: [ProfileStreamEvent] = []
            for try await event in events { received.append(event) }
            #expect(received == [.profile(.fixture())])
        }

        /// AC1, AC5: a payload-less `notifications` event is a signal; it never ends the stream.
        @Test static func givenNotificationsEvents_whenProfileEvents_thenYieldsSignalsBetweenProfilesAndKeepsGoing() async throws {
            let client = APIClientMock(result: .success(Data()), lines: ["event: profile", ada, "event: notifications", "data: {}", "event: notifications", "data: {}", "event: profile", ada])
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            var received: [ProfileStreamEvent] = []
            for try await event in events { received.append(event) }
            #expect(received == [.profile(.fixture()), .notificationsChanged, .notificationsChanged, .profile(.fixture())])
        }

        @Test static func givenUndecodableData_whenProfileEvents_thenStreamFailsUnexpected() async throws {
            let client = APIClientMock(result: .success(Data()), lines: ["event: profile", "data: nope"])
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            await #expect(throws: AuthError.unexpected) {
                for try await _ in events {}
            }
        }

        @Test static func givenSessionExpired_whenProfileEvents_thenThrowsSessionExpired() async {
            let client = APIClientMock(result: .failure(.httpStatus(401, code: "session_expired")))
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.profileEvents() }
        }

        @Test static func givenOtherUnauthorized_whenProfileEvents_thenThrowsSignedOut() async {
            let client = APIClientMock(result: .failure(.httpStatus(401, code: "unauthenticated")))
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: AuthError.signedOut) { _ = try await sut.profileEvents() }
        }

        @Test static func givenTransportError_whenProfileEvents_thenThrowsTransport() async {
            let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            await #expect(throws: AuthError.transport) { _ = try await sut.profileEvents() }
        }

        @Test static func givenConnectionLostMidStream_whenIterating_thenStreamFailsTransport() async throws {
            let client = APIClientMock(result: .success(Data()), lines: ["event: profile", ada], linesError: URLError(.networkConnectionLost))
            let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

            let events = try await sut.profileEvents()

            await #expect(throws: AuthError.transport) {
                for try await _ in events {}
            }
        }
    }

    @Test func givenPasskeysFixture_whenTwoFactorStatus_thenCountsThemFromThePasskeysRoute() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("passkeys")))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        let status = try await sut.twoFactorStatus()

        #expect(status == TwoFactorStatus(passkeyCount: 2))
        #expect(await client.endpoints as? [UserEndpoint] == [.passkeys])
    }

    @Test func givenMalformedBody_whenTwoFactorStatus_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data("{}".utf8)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) { _ = try await sut.twoFactorStatus() }
    }

    @Test(arguments: [
        (401, "unauthenticated", AuthError.signedOut),
        (401, "session_expired", AuthError.sessionExpired),
        (500, nil, AuthError.unexpected),
    ] as [(Int, String?, AuthError)])
    func givenHTTPFailure_whenTwoFactorStatus_thenMapsToAuthError(status: Int, code: String?, expected: AuthError) async {
        let client = APIClientMock(result: .failure(.httpStatus(status, code: code)))
        let sut = DefaultUserNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: expected) { _ = try await sut.twoFactorStatus() }
    }
}
