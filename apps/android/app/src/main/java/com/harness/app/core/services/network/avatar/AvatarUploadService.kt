package com.harness.app.core.services.network.avatar

import com.harness.app.core.model.AuthError
import com.harness.app.core.services.network.HttpMethod
import com.harness.app.core.services.network.HttpRequest
import com.harness.app.core.services.network.HttpSession
import java.net.MalformedURLException
import java.net.URI
import java.net.URISyntaxException
import kotlin.coroutines.cancellation.CancellationException

/** Sends the photo bytes to the presigned storage URL. Throws [AuthError] only. */
internal interface AvatarUploadService {
    /** PUTs [bytes] to [uploadUrl] with exactly [contentType], the one the URL was signed for. */
    suspend fun put(uploadUrl: String, contentType: String, bytes: ByteArray)
}

/**
 * Goes through the shared [HttpSession], not the `ApiClient`: the client would add the Bearer token and a JSON
 * `Content-Type`, and the API token must never reach the storage host (D28).
 */
internal class DefaultAvatarUploadService(private val session: HttpSession) : AvatarUploadService {

    override suspend fun put(uploadUrl: String, contentType: String, bytes: ByteArray) {
        val request = HttpRequest(
            url = parse(uploadUrl),
            method = HttpMethod.PUT,
            headers = mapOf(CONTENT_TYPE to contentType),
            body = bytes,
        )
        val response = try {
            session.execute(request)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            throw AuthError.Transport
        }
        if (response.statusCode !in 200..299) throw AuthError.AvatarNotUploaded
    }

    private fun parse(uploadUrl: String) = try {
        URI(uploadUrl).toURL().also { if (it.protocol != "https" && it.protocol != "http") throw AuthError.Unexpected }
    } catch (error: URISyntaxException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    } catch (error: MalformedURLException) {
        throw AuthError.Unexpected
    }
}

private const val CONTENT_TYPE = "Content-Type"
