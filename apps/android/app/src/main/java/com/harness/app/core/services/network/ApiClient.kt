package com.harness.app.core.services.network

import java.net.MalformedURLException
import java.net.URI
import java.net.URISyntaxException
import java.net.URL
import java.net.URLEncoder
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Sends requests and returns the raw response body. Decoding is the job of the network services. */
internal interface ApiClient {
    /** Throws [ApiError]. */
    suspend fun send(endpoint: Endpoint): ByteArray = sendForResponse(endpoint).body

    /** Like [send] but also exposes the 2xx status, for the one call whose status tells the answer apart (D30). Throws [ApiError]. */
    suspend fun sendForResponse(endpoint: Endpoint): HttpResponse
}

/** Adds the Bearer token from [tokenProvider] to authenticated endpoints only; a hand-set `Authorization` is dropped (D48). */
internal class DefaultApiClient(
    private val configuration: ApiConfiguration,
    private val session: HttpSession,
    private val tokenProvider: TokenProvider,
    /** Sent on every request as `User-Agent`, so the API labels this device (`Harness-Android/<versionName>`). */
    private val userAgent: String,
) : ApiClient {

    override suspend fun sendForResponse(endpoint: Endpoint): HttpResponse {
        val request = HttpRequest(makeUrl(endpoint), endpoint.method, makeHeaders(endpoint), endpoint.body)
        val response = try {
            session.execute(request)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            throw ApiError.Transport(error)
        }
        if (response.statusCode !in 200..299) {
            throw ApiError.HttpStatus(response.statusCode, response.body.errorCode())
        }
        return response
    }

    private suspend fun makeHeaders(endpoint: Endpoint): Map<String, String> {
        val headers = endpoint.headers
            .filterKeys { !it.equals(AUTHORIZATION, ignoreCase = true) && !it.equals(USER_AGENT, ignoreCase = true) }
            .toMutableMap()
        headers[USER_AGENT] = userAgent
        if (endpoint.body != null) headers[CONTENT_TYPE] = JSON_MEDIA_TYPE
        if (endpoint.requiresAuthentication) {
            // No token: send as is, the server answers 401.
            readToken()?.let { headers[AUTHORIZATION] = "Bearer $it" }
        }
        return headers
    }

    /** An unreadable store is not "no session": a header-less call would come back 401 and wipe it. */
    private suspend fun readToken(): String? = try {
        tokenProvider.token()
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        throw ApiError.Transport(error)
    }

    private suspend fun makeUrl(endpoint: Endpoint): URL {
        val query = endpoint.queryItems.joinToString("&") { (name, value) ->
            "${URLEncoder.encode(name, "UTF-8")}=${URLEncoder.encode(value, "UTF-8")}"
        }
        val spec = configuration.baseUrl() + endpoint.path + if (query.isEmpty()) "" else "?$query"
        val url = try {
            URI(spec).toURL()
        } catch (error: URISyntaxException) {
            throw ApiError.InvalidUrl
        } catch (error: IllegalArgumentException) {
            throw ApiError.InvalidUrl
        } catch (error: MalformedURLException) {
            throw ApiError.InvalidUrl
        }
        if (url.protocol != "http" && url.protocol != "https") throw ApiError.InvalidUrl
        if (url.port !in -1..65535) throw ApiError.InvalidUrl
        return url
    }
}

private const val AUTHORIZATION = "Authorization"
private const val USER_AGENT = "User-Agent"
private const val CONTENT_TYPE = "Content-Type"
private const val JSON_MEDIA_TYPE = "application/json"

private val errorJson = Json { ignoreUnknownKeys = true }

/** The `code` of an error body, `null` when the body is not one. */
private fun ByteArray.errorCode(): String? = try {
    errorJson.decodeFromString<ErrorApiModel>(decodeToString()).code
} catch (error: SerializationException) {
    null
} catch (error: IllegalArgumentException) {
    null
}
