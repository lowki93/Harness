import Foundation
import Testing
@testable import Harness

struct AuthEndpointTests {
    private static func json(_ endpoint: AuthEndpoint) throws -> [String: String] {
        let body = try #require(endpoint.body)
        return try JSONDecoder().decode([String: String].self, from: body)
    }

    @Test func givenSignUp_thenPostsCredentialsToV1() throws {
        let sut = AuthEndpoint.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

        #expect(sut.path == "/v1/auth/sign-up")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["email": "a@b.co", "password": "secret123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenLogIn_thenPostsCredentialsToV1() throws {
        let sut = AuthEndpoint.logIn(email: .fixture("a@b.co"), password: .fixture("secret123"))

        #expect(sut.path == "/v1/auth/log-in")
        #expect(sut.method == .post)
        #expect(try Self.json(sut) == ["email": "a@b.co", "password": "secret123"])
        #expect(sut.headers.isEmpty)
        #expect(!sut.requiresAuthentication)
    }

    @Test func givenLogOut_thenPostsAndRequiresAuthentication() {
        let sut = AuthEndpoint.logOut

        #expect(sut.path == "/v1/auth/log-out")
        #expect(sut.method == .post)
        #expect(sut.body == nil)
        #expect(sut.headers.isEmpty)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenMe_thenGetsAndRequiresAuthentication() {
        let sut = AuthEndpoint.me

        #expect(sut.path == "/v1/users/me")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.headers.isEmpty)
        #expect(sut.requiresAuthentication)
    }
}
