package com.harness.app.core.services.network

import com.harness.app.mock.services.network.HttpSessionMock
import com.harness.app.mock.services.network.TokenProviderMock
import java.io.IOException
import java.net.SocketTimeoutException
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private const val BASE_URL = "http://10.0.2.2:3000"

private class TestEndpoint(
    override val path: String,
    override val method: HttpMethod = HttpMethod.GET,
    override val queryItems: List<Pair<String, String>> = emptyList(),
    override val headers: Map<String, String> = emptyMap(),
    override val body: ByteArray? = null,
    override val requiresAuthentication: Boolean = false,
) : Endpoint

/** The token provider defaults to one without a session, so public-endpoint tests need not build it. */
private fun apiClient(
    configuration: ApiConfiguration,
    session: HttpSession,
    tokenProvider: TokenProvider = TokenProviderMock(),
) = DefaultApiClient(configuration, session, tokenProvider, USER_AGENT)

private const val USER_AGENT = "Harness-Android/1.2.3"

@RunWith(Enclosed::class)
class DefaultApiClientTests {

    class Success {
        private val body = """{"status":"ok"}""".toByteArray()
        private val session = HttpSessionMock(statusCode = 200, body = body)
        private val client = apiClient(ApiConfiguration(BASE_URL), session)

        @Test
        fun givenSuccessResponse_whenSending_thenReturnsExactBody() = runTest {
            val received = client.send(TestEndpoint("/health"))

            assertArrayEquals(body, received)
        }

        @Test
        fun givenBaseUrlWithPathPrefix_whenSending_thenPrefixIsKept() = runTest {
            val prefixed = apiClient(ApiConfiguration("https://staging.example.com/api"), session)

            prefixed.send(TestEndpoint("/v1/auth/log-in"))

            assertEquals("https://staging.example.com/api/v1/auth/log-in", session.requests.single().url.toString())
        }

        @Test
        fun givenBaseUrlChangesAfterTheClientIsBuilt_whenSending_thenUsesTheNewOne() = runTest {
            var baseUrl = "https://one.example.com"
            val dynamic = apiClient(ApiConfiguration { baseUrl }, session)

            baseUrl = "https://two.example.com/api"
            dynamic.send(TestEndpoint("/health"))

            assertEquals("https://two.example.com/api/health", session.requests.single().url.toString())
        }

        @Test
        fun givenAnyStatusIn2xx_whenSending_thenReturnsBody() = runTest {
            val created = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(statusCode = 201, body = body))

            assertArrayEquals(body, created.send(TestEndpoint("/items")))
        }

        @Test
        fun givenAnyStatusIn2xx_whenSendingForResponse_thenExposesTheStatusAndTheBody() = runTest {
            val accepted = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(statusCode = 202, body = body))

            val response = accepted.sendForResponse(TestEndpoint("/log-in"))

            assertEquals(202, response.statusCode)
            assertArrayEquals(body, response.body)
        }
    }

    class RequestBuilding {
        private val session = HttpSessionMock(statusCode = 200)
        private val client = apiClient(ApiConfiguration(BASE_URL), session)

        @Test
        fun givenPath_whenSending_thenUrlIsBaseUrlPlusPath() = runTest {
            client.send(TestEndpoint("/health"))

            assertEquals("http://10.0.2.2:3000/health", session.requests.single().url.toString())
        }

        @Test
        fun givenQueryItems_whenSending_thenUrlContainsEncodedQuery() = runTest {
            client.send(TestEndpoint("/search", queryItems = listOf("q" to "a b", "page" to "2")))

            assertEquals("http://10.0.2.2:3000/search?q=a+b&page=2", session.requests.single().url.toString())
        }

        @Test
        fun givenNoQueryItems_whenSending_thenUrlHasNoQuery() = runTest {
            client.send(TestEndpoint("/health"))

            assertEquals(null, session.requests.single().url.query)
        }

        @Test
        fun givenDefaultMethod_whenSending_thenMethodIsGet() = runTest {
            client.send(TestEndpoint("/health"))

            assertEquals(HttpMethod.GET, session.requests.single().method)
        }

        @Test
        fun givenPostEndpoint_whenSending_thenMethodIsPost() = runTest {
            client.send(TestEndpoint("/items", method = HttpMethod.POST))

            assertEquals(HttpMethod.POST, session.requests.single().method)
        }

        @Test
        fun givenBodyAndHeaders_whenSending_thenRequestCarriesThemWithJsonContentType() = runTest {
            val body = """{"email":"ada@example.com"}""".toByteArray()

            client.send(TestEndpoint("/items", HttpMethod.POST, headers = mapOf("X-Trace" to "1"), body = body))

            val request = session.requests.single()
            assertArrayEquals(body, request.body)
            assertEquals("1", request.headers["X-Trace"])
            assertEquals("application/json", request.headers["Content-Type"])
        }

        @Test
        fun givenNoBody_whenSending_thenNoBodyAndNoContentType() = runTest {
            client.send(TestEndpoint("/health"))

            val request = session.requests.single()
            assertNull(request.body)
            assertFalse(request.headers.containsKey("Content-Type"))
        }
    }

    class UserAgent {
        private val session = HttpSessionMock(statusCode = 200)
        private val client = apiClient(ApiConfiguration(BASE_URL), session)

        @Test
        fun givenAnEndpoint_whenSending_thenRequestCarriesTheAppUserAgent() = runTest {
            client.send(TestEndpoint("/health"))

            assertEquals("Harness-Android/1.2.3", session.requests.single().headers["User-Agent"])
        }

        @Test
        fun givenAHandSetUserAgent_whenSending_thenTheAppUserAgentWins() = runTest {
            client.send(TestEndpoint("/health", headers = mapOf("user-agent" to "forged")))

            val headers = session.requests.single().headers.filterKeys { it.equals("User-Agent", ignoreCase = true) }
            assertEquals(mapOf("User-Agent" to "Harness-Android/1.2.3"), headers)
        }
    }

    class Authentication {
        private val session = HttpSessionMock(statusCode = 200)

        @Test
        fun givenAuthenticatedEndpointAndToken_whenSending_thenRequestCarriesBearer() = runTest {
            val client = apiClient(ApiConfiguration(BASE_URL), session, TokenProviderMock("tok_abc123"))

            client.send(TestEndpoint("/v1/users/me", requiresAuthentication = true))

            assertEquals("Bearer tok_abc123", session.requests.single().headers["Authorization"])
        }

        @Test
        fun givenPublicEndpointAndToken_whenSending_thenNoAuthorizationAndTokenNeverRead() = runTest {
            val tokenProvider = TokenProviderMock("tok_abc123")
            val client = apiClient(ApiConfiguration(BASE_URL), session, tokenProvider)

            client.send(TestEndpoint("/v1/auth/log-in", requiresAuthentication = false))

            assertFalse(session.requests.single().headers.containsKey("Authorization"))
            assertEquals(0, tokenProvider.readCount)
        }

        @Test
        fun givenPublicEndpointWithHandSetAuthorization_whenSending_thenTheHeaderIsDropped() = runTest {
            val client = apiClient(ApiConfiguration(BASE_URL), session, TokenProviderMock("tok_abc123"))

            client.send(TestEndpoint("/v1/auth/log-in", headers = mapOf("authorization" to "Bearer forged")))

            assertTrue(session.requests.single().headers.keys.none { it.equals("Authorization", ignoreCase = true) })
        }

        @Test
        fun givenAuthenticatedEndpointWithHandSetAuthorization_whenSending_thenTheProviderTokenWins() = runTest {
            val client = apiClient(ApiConfiguration(BASE_URL), session, TokenProviderMock("tok_abc123"))

            client.send(
                TestEndpoint(
                    "/v1/users/me",
                    headers = mapOf("AUTHORIZATION" to "Bearer forged"),
                    requiresAuthentication = true,
                ),
            )

            val authorization = session.requests.single().headers.filterKeys { it.equals("Authorization", ignoreCase = true) }
            assertEquals(mapOf("Authorization" to "Bearer tok_abc123"), authorization)
        }

        @Test
        fun givenAuthenticatedEndpoint_whenSending_thenTheTokenIsReadOnce() = runTest {
            val tokenProvider = TokenProviderMock("tok_abc123")
            val client = apiClient(ApiConfiguration(BASE_URL), session, tokenProvider)

            client.send(TestEndpoint("/v1/users/me", requiresAuthentication = true))

            assertEquals(1, tokenProvider.readCount)
        }

        @Test
        fun givenAuthenticatedEndpointAndNoToken_whenSending_thenSendsWithoutAuthorization() = runTest {
            val client = apiClient(ApiConfiguration(BASE_URL), session, TokenProviderMock(token = null))

            client.send(TestEndpoint("/v1/users/me", requiresAuthentication = true))

            assertFalse(session.requests.single().headers.containsKey("Authorization"))
        }

        @Test
        fun givenUnreadableToken_whenSending_thenThrowsTransportWithoutRequest() = runTest {
            val cause = IllegalStateException("keystore unavailable")
            val client = apiClient(ApiConfiguration(BASE_URL), session, TokenProviderMock(Result.failure(cause)))

            val error = runCatching { client.send(TestEndpoint("/v1/users/me", requiresAuthentication = true)) }
                .exceptionOrNull()

            assertEquals(cause, (error as ApiError.Transport).cause)
            assertEquals(0, session.requests.size)
        }

        @Test
        fun givenCancelledTokenRead_whenSending_thenRethrowsCancellation() = runTest {
            val tokenProvider = TokenProviderMock(Result.failure(CancellationException("cancelled")))
            val client = apiClient(ApiConfiguration(BASE_URL), session, tokenProvider)

            val error = runCatching { client.send(TestEndpoint("/v1/users/me", requiresAuthentication = true)) }
                .exceptionOrNull()

            assertTrue(error is CancellationException)
        }
    }

    class HttpStatusFailure {
        @Test
        fun givenNon2xxResponse_whenSending_thenThrowsHttpStatusWithCode() = runTest {
            val client = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(statusCode = 503))

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(ApiError.HttpStatus(503), error)
        }

        @Test
        fun givenRedirectStatus_whenSending_thenThrowsHttpStatus() = runTest {
            val client = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(statusCode = 302))

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(ApiError.HttpStatus(302), error)
        }

        @Test
        fun givenErrorBodyWithCode_whenSending_thenHttpStatusCarriesTheCode() = runTest {
            val body = """{"code":"session_expired"}""".toByteArray()
            val client = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(statusCode = 401, body = body))

            val error = runCatching { client.send(TestEndpoint("/v1/users/me")) }.exceptionOrNull()

            assertEquals(ApiError.HttpStatus(401, "session_expired"), error)
        }

        @Test
        fun givenErrorBodyWithExtraFields_whenSending_thenHttpStatusCarriesTheCode() = runTest {
            val body = """{"code":"email_taken","message":"taken"}""".toByteArray()
            val client = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(statusCode = 409, body = body))

            val error = runCatching { client.send(TestEndpoint("/v1/auth/sign-up")) }.exceptionOrNull()

            assertEquals(ApiError.HttpStatus(409, "email_taken"), error)
        }

        @Test
        fun givenErrorBodyWithoutCode_whenSending_thenErrorCodeIsNull() = runTest {
            val body = "<html>Bad gateway</html>".toByteArray()
            val client = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(statusCode = 502, body = body))

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(ApiError.HttpStatus(502, null), error)
        }
    }

    class InvalidUrlFailure {
        @Test
        fun givenMalformedBaseUrl_whenSending_thenThrowsInvalidUrl() = runTest {
            val session = HttpSessionMock(statusCode = 200)
            val client = apiClient(ApiConfiguration("not a url"), session)

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(ApiError.InvalidUrl, error)
        }

        @Test
        fun givenMalformedBaseUrl_whenSending_thenSessionIsNeverCalled() = runTest {
            val session = HttpSessionMock(statusCode = 200)
            val client = apiClient(ApiConfiguration("not a url"), session)

            runCatching { client.send(TestEndpoint("/health")) }

            assertEquals(0, session.requests.size)
        }

        @Test
        fun givenPortOutOfRange_whenSending_thenThrowsInvalidUrl() = runTest {
            val session = HttpSessionMock(statusCode = 200)
            val client = apiClient(ApiConfiguration("http://127.0.0.1:99999"), session)

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(ApiError.InvalidUrl, error)
            assertEquals(0, session.requests.size)
        }

        @Test
        fun givenNonHttpScheme_whenSending_thenThrowsInvalidUrl() = runTest {
            val session = HttpSessionMock(statusCode = 200)
            val client = apiClient(ApiConfiguration("ftp://127.0.0.1"), session)

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(ApiError.InvalidUrl, error)
            assertEquals(0, session.requests.size)
        }

        @Test
        fun givenSpaceInPath_whenSending_thenThrowsInvalidUrl() = runTest {
            val session = HttpSessionMock(statusCode = 200)
            val client = apiClient(ApiConfiguration(BASE_URL), session)

            val error = runCatching { client.send(TestEndpoint("/ec ho")) }.exceptionOrNull()

            assertEquals(ApiError.InvalidUrl, error)
            assertEquals(0, session.requests.size)
        }
    }

    class Cancellation {
        @Test
        fun givenCancellation_whenSending_thenRethrowsCancellationNotTransport() = runTest {
            val client = apiClient(
                ApiConfiguration(BASE_URL),
                HttpSessionMock(Result.failure(CancellationException("cancelled"))),
            )

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertTrue(error is CancellationException)
        }
    }

    class TransportFailure {
        @Test
        fun givenIoException_whenSending_thenThrowsTransportWithCause() = runTest {
            val cause = IOException("connection reset")
            val client = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(Result.failure(cause)))

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(cause, (error as ApiError.Transport).cause)
        }

        @Test
        fun givenSocketTimeout_whenSending_thenThrowsTransport() = runTest {
            val client = apiClient(
                ApiConfiguration(BASE_URL),
                HttpSessionMock(Result.failure(SocketTimeoutException("timeout"))),
            )

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(true, error is ApiError.Transport)
        }

        @Test
        fun givenNonIoException_whenSending_thenThrowsTransport() = runTest {
            val cause = IllegalStateException("boom")
            val client = apiClient(ApiConfiguration(BASE_URL), HttpSessionMock(Result.failure(cause)))

            val error = runCatching { client.send(TestEndpoint("/health")) }.exceptionOrNull()

            assertEquals(cause, (error as ApiError.Transport).cause)
        }
    }

    class Lines {
        private val session = HttpSessionMock(statusCode = 200)

        private fun client(tokenProvider: TokenProvider = TokenProviderMock("tok_abc123")) =
            apiClient(ApiConfiguration(BASE_URL), session, tokenProvider)

        @Test
        fun givenAnAuthenticatedEndpoint_whenReadingLines_thenSendsTheBearerTokenAndTheUserAgent() = runTest {
            session.linesFlow = flowOf("event: profile")

            val lines = client().lines(TestEndpoint("/v1/users/me/events", requiresAuthentication = true)).toList()

            val request = session.requests.single()
            assertEquals(listOf("event: profile"), lines)
            assertEquals("http://10.0.2.2:3000/v1/users/me/events", request.url.toString())
            assertEquals("Bearer tok_abc123", request.headers["Authorization"])
            assertEquals(USER_AGENT, request.headers["User-Agent"])
        }

        @Test
        fun givenAPublicEndpoint_whenReadingLines_thenNoTokenIsRead() = runTest {
            val tokenProvider = TokenProviderMock("tok_abc123")

            client(tokenProvider).lines(TestEndpoint("/open", requiresAuthentication = false)).toList()

            assertNull(session.requests.single().headers["Authorization"])
            assertEquals(0, tokenProvider.readCount)
        }

        @Test
        fun givenAHandSetAuthorization_whenReadingLines_thenItIsDropped() = runTest {
            client(TokenProviderMock(token = null))
                .lines(TestEndpoint("/events", headers = mapOf("Authorization" to "Bearer forged"), requiresAuthentication = true)).toList()

            assertNull(session.requests.single().headers["Authorization"])
        }

        @Test
        fun givenANon2xxAnswer_whenReadingLines_thenFailsWithTheStatusAndCodeBeforeAnyLine() = runTest {
            session.linesFlow = flow { throw HttpStatusException(401, """{"code":"session_expired"}""".toByteArray()) }
            val lines = mutableListOf<String>()

            val error = runCatching { client().lines(TestEndpoint("/events", requiresAuthentication = true)).collect { lines += it } }.exceptionOrNull()

            assertEquals(ApiError.HttpStatus(401, "session_expired"), error)
            assertTrue(lines.isEmpty())
        }

        @Test
        fun givenAFailingConnection_whenReadingLines_thenFailsWithTransport() = runTest {
            session.linesFlow = flow { throw SocketTimeoutException("slow") }

            val error = runCatching { client().lines(TestEndpoint("/events")).toList() }.exceptionOrNull()

            assertTrue(error is ApiError.Transport)
        }

        @Test
        fun givenAnInvalidUrl_whenReadingLines_thenFailsWithInvalidUrl() = runTest {
            val bad = apiClient(ApiConfiguration("ftp://host"), session)

            val error = runCatching { bad.lines(TestEndpoint("/events")).toList() }.exceptionOrNull()

            assertEquals(ApiError.InvalidUrl, error)
        }

        @Test
        fun givenAnUnreadableTokenStore_whenReadingLines_thenFailsWithTransportAndSendsNothing() = runTest {
            val error = runCatching {
                client(TokenProviderMock(Result.failure(IOException("keystore")))).lines(TestEndpoint("/events", requiresAuthentication = true)).toList()
            }.exceptionOrNull()

            assertTrue(error is ApiError.Transport)
            assertTrue(session.requests.isEmpty())
        }
    }
}
