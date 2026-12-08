import Foundation
import Testing
@testable import Harness

struct DefaultAPIClientTests {
    private struct TestEndpoint: Endpoint {
        var path = "/items"
        var method = HTTPMethod.get
        var queryItems = [URLQueryItem(name: "page", value: "2")]
        var headers: [String: String] = [:]
        var body: Data?
        var requiresAuthentication = true
    }

    enum Success {
        @Test static func givenSuccessResponse_whenSend_thenReturnsExactBody() async throws {
            let body = Data(#"{"status":"ok"}"#.utf8)
            let session = HTTPSessionMock(statusCode: 200, body: body)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            let received = try await sut.send(TestEndpoint())

            #expect(received == body)
        }

        @Test static func givenAcceptedResponse_whenResponse_thenExposesTheStatusAndTheBody() async throws {
            let body = Data(#"{"verificationToken":"vt_abc123"}"#.utf8)
            let session = HTTPSessionMock(statusCode: 202, body: body)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            let response = try await sut.response(for: TestEndpoint())

            #expect(response.statusCode == 202)
            #expect(response.data == body)
        }

        @Test static func givenFailureStatus_whenResponse_thenStillThrowsHTTPStatus() async {
            let session = HTTPSessionMock(statusCode: 400, body: try! Fixture.data("error-incorrect-code"))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.httpStatus(400, code: "incorrect_code")) {
                _ = try await sut.response(for: TestEndpoint())
            }
        }

        @Test static func givenEndpoint_whenSend_thenRequestHasURLAndMethod() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            _ = try await sut.send(TestEndpoint(method: .post))

            let request = try #require(await session.requests.first)
            #expect(request.url?.absoluteString == "http://localhost:3000/items?page=2")
            #expect(request.httpMethod == "POST")
        }

        @Test static func givenNoQueryItems_whenSend_thenURLHasNoQuery() async throws {
            let session = HTTPSessionMock(statusCode: 204)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            _ = try await sut.send(TestEndpoint(queryItems: []))

            let request = try #require(await session.requests.first)
            #expect(request.url?.absoluteString == "http://localhost:3000/items")
        }
    }

    enum Request {
        @Test static func givenBodyAndHeaders_whenSend_thenRequestCarriesThem() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session)
            let body = Data(#"{"email":"a@b.co"}"#.utf8)

            _ = try await sut.send(TestEndpoint(headers: ["Accept": "application/json"], body: body))

            let request = try #require(await session.requests.first)
            #expect(request.httpBody == body)
            #expect(request.value(forHTTPHeaderField: "Accept") == "application/json")
            #expect(request.value(forHTTPHeaderField: "Content-Type") == "application/json")
        }

        @Test static func givenNoBody_whenSend_thenNoContentType() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            _ = try await sut.send(TestEndpoint())

            let request = try #require(await session.requests.first)
            #expect(request.httpBody == nil)
            #expect(request.value(forHTTPHeaderField: "Content-Type") == nil)
        }
    }

    enum UserAgent {
        @Test static func givenAuthenticatedEndpoint_whenSend_thenRequestCarriesTheUserAgent() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            _ = try await sut.send(TestEndpoint(requiresAuthentication: true))

            let request = try #require(await session.requests.first)
            #expect(request.value(forHTTPHeaderField: "User-Agent") == "Harness-iOS/1.2 (iPhone)")
        }

        @Test static func givenPublicEndpoint_whenSend_thenRequestCarriesTheUserAgent() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            _ = try await sut.send(TestEndpoint(requiresAuthentication: false))

            let request = try #require(await session.requests.first)
            #expect(request.value(forHTTPHeaderField: "User-Agent") == "Harness-iOS/1.2 (iPhone)")
        }

        @Test static func givenEndpointWithItsOwnUserAgent_whenSend_thenTheClientValueWins() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            _ = try await sut.send(TestEndpoint(headers: ["User-Agent": "forged"]))

            let request = try #require(await session.requests.first)
            #expect(request.value(forHTTPHeaderField: "User-Agent") == "Harness-iOS/1.2 (iPhone)")
        }
    }

    enum Authentication {
        @Test static func givenAuthenticatedEndpointAndToken_whenSend_thenRequestCarriesBearer() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(token: "tok_abc123"))

            _ = try await sut.send(TestEndpoint(requiresAuthentication: true))

            let request = try #require(await session.requests.first)
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer tok_abc123")
        }

        @Test static func givenPublicEndpointAndToken_whenSend_thenRequestHasNoAuthorization() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(token: "tok_abc123"))

            _ = try await sut.send(TestEndpoint(requiresAuthentication: false))

            let request = try #require(await session.requests.first)
            #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
        }

        @Test static func givenPublicEndpointWithHandSetAuthorization_whenSend_thenTheHeaderIsDropped() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(token: "tok_abc123"))

            _ = try await sut.send(TestEndpoint(headers: ["Authorization": "Bearer forged"], requiresAuthentication: false))

            let request = try #require(await session.requests.first)
            #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
        }

        @Test static func givenAuthenticatedEndpointWithHandSetAuthorization_whenSend_thenTheProviderTokenWins() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(token: "tok_abc123"))

            _ = try await sut.send(TestEndpoint(headers: ["authorization": "Bearer forged"]))

            let request = try #require(await session.requests.first)
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer tok_abc123")
        }

        @Test static func givenPublicEndpoint_whenSend_thenTheTokenIsNeverRead() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let provider = TokenProviderMock(token: "tok_abc123")
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: provider)

            _ = try await sut.send(TestEndpoint(requiresAuthentication: false))

            #expect(await provider.readCount == 0)
        }

        @Test static func givenAuthenticatedEndpoint_whenSend_thenTheTokenIsReadOnce() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let provider = TokenProviderMock(token: "tok_abc123")
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: provider)

            _ = try await sut.send(TestEndpoint(requiresAuthentication: true))

            #expect(await provider.readCount == 1)
        }

        @Test static func givenAuthenticatedEndpointAndNoToken_whenSend_thenSendsWithoutAuthorization() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(token: nil))

            _ = try await sut.send(TestEndpoint(requiresAuthentication: true))

            let request = try #require(await session.requests.first)
            #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
        }

        @Test static func givenNoToken_whenServerAnswers401_thenThrowsHTTPStatus() async {
            let session = HTTPSessionMock(statusCode: 401, body: try! Fixture.data("error-unauthenticated"))
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(token: nil))

            await #expect(throws: APIError.httpStatus(401, code: "unauthenticated")) {
                _ = try await sut.send(TestEndpoint(requiresAuthentication: true))
            }
        }

        @Test static func givenUnreadableToken_whenSend_thenThrowsTransportWithoutRequest() async {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(error: SessionStorageMockError.unreadable))

            await #expect(throws: APIError.transport(URLError(.userAuthenticationRequired))) {
                _ = try await sut.send(TestEndpoint(requiresAuthentication: true))
            }
            #expect(await session.requests.isEmpty)
        }
    }

    enum Failure {
        @Test static func givenErrorBodyWithCode_whenSend_thenHTTPStatusCarriesCode() async throws {
            let session = HTTPSessionMock(statusCode: 401, body: try Fixture.data("error-session-expired"))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.httpStatus(401, code: "session_expired")) {
                _ = try await sut.send(TestEndpoint())
            }
        }

        @Test static func givenErrorBodyWithoutCode_whenSend_thenCodeIsNil() async {
            let session = HTTPSessionMock(statusCode: 500, body: Data(#"{"message":"boom"}"#.utf8))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.httpStatus(500, code: nil)) {
                _ = try await sut.send(TestEndpoint())
            }
        }

        @Test(arguments: [400, 401, 404, 500, 503])
        static func givenFailureStatus_whenSend_thenThrowsHTTPStatus(statusCode: Int) async {
            let session = HTTPSessionMock(statusCode: statusCode)
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.httpStatus(statusCode, code: nil)) {
                _ = try await sut.send(TestEndpoint())
            }
        }

        @Test static func givenNonHTTPResponse_whenSend_thenThrowsInvalidResponse() async {
            let response = URLResponse(url: URL(string: "http://localhost:3000")!, mimeType: nil, expectedContentLength: 0, textEncodingName: nil)
            let session = HTTPSessionMock(result: .success((Data(), response)))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.invalidResponse) {
                _ = try await sut.send(TestEndpoint())
            }
        }

        @Test static func givenURLError_whenSend_thenThrowsTransport() async {
            let session = HTTPSessionMock(result: .failure(URLError(.timedOut)))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.transport(URLError(.timedOut))) {
                _ = try await sut.send(TestEndpoint())
            }
        }

        @Test static func givenCancellation_whenSend_thenThrowsTransportCancelled() async {
            let session = HTTPSessionMock(result: .failure(CancellationError()))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.transport(URLError(.cancelled))) {
                _ = try await sut.send(TestEndpoint())
            }
        }
    }

    enum Lines {
        @Test static func givenStreamBody_whenLines_thenYieldsEachLine() async throws {
            let session = HTTPSessionMock(statusCode: 200, body: Data("event: profile\ndata: {}".utf8))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            let lines = try await sut.lines(for: TestEndpoint())

            var received: [String] = []
            for try await line in lines { received.append(line) }
            #expect(received == ["event: profile", "data: {}"])
        }

        @Test static func givenAuthenticatedEndpoint_whenLines_thenSetsBearerAndUserAgent() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(token: "tok_abc123"))

            _ = try await sut.lines(for: TestEndpoint())

            let request = try #require(await session.linesRequests.first)
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer tok_abc123")
            #expect(request.value(forHTTPHeaderField: "User-Agent") == "Harness-iOS/1.2 (iPhone)")
            #expect(request.url?.absoluteString == "http://localhost:3000/items?page=2")
        }

        @Test static func givenPublicEndpoint_whenLines_thenNoBearer() async throws {
            let session = HTTPSessionMock(statusCode: 200)
            let tokens = TokenProviderMock(token: "tok_abc123")
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: tokens)

            _ = try await sut.lines(for: TestEndpoint(requiresAuthentication: false))

            let request = try #require(await session.linesRequests.first)
            #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
            #expect(await tokens.readCount == 0)
        }

        @Test static func givenUnauthorized_whenLines_thenThrowsHTTPStatusWithTheBodyCode() async {
            let session = HTTPSessionMock(statusCode: 401, body: try! Fixture.data("error-session-expired"))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.httpStatus(401, code: "session_expired")) {
                _ = try await sut.lines(for: TestEndpoint())
            }
        }

        @Test static func givenUnreadableToken_whenLines_thenThrowsTransportWithoutRequest() async {
            let session = HTTPSessionMock(statusCode: 200)
            let sut = DefaultAPIClientTests.makeSUT(session: session, tokenProvider: TokenProviderMock(error: SessionStorageMockError.unreadable))

            await #expect(throws: APIError.transport(URLError(.userAuthenticationRequired))) {
                _ = try await sut.lines(for: TestEndpoint())
            }
            #expect(await session.linesRequests.isEmpty)
        }

        @Test static func givenURLError_whenLines_thenThrowsTransport() async {
            let session = HTTPSessionMock(result: .failure(URLError(.timedOut)))
            let sut = DefaultAPIClientTests.makeSUT(session: session)

            await #expect(throws: APIError.transport(URLError(.timedOut))) {
                _ = try await sut.lines(for: TestEndpoint())
            }
        }
    }
}

private extension DefaultAPIClientTests {
    static func makeSUT(session: some HTTPSession, tokenProvider: some TokenProvider = TokenProviderMock()) -> DefaultAPIClient {
        DefaultAPIClient(
            configuration: APIConfiguration(baseURL: URL(string: "http://localhost:3000")!),
            session: session,
            tokenProvider: tokenProvider,
            userAgent: "Harness-iOS/1.2 (iPhone)"
        )
    }
}
