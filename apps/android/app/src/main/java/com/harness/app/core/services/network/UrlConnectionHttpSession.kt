package com.harness.app.core.services.network

import java.net.HttpURLConnection
import kotlinx.coroutines.Job
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext

internal const val TIMEOUT_MILLIS = 10_000

/**
 * Blocking `HttpURLConnection` work runs on the injected [dispatcher] (`Dispatchers.IO` in production).
 * No HTTP cache: responses carry user data (`/v1/users/me`) that must not outlive log out.
 */
internal class UrlConnectionHttpSession(
    private val dispatcher: CoroutineDispatcher,
) : HttpSession {

    override suspend fun execute(request: HttpRequest): HttpResponse = withContext(dispatcher) {
        val connection = request.url.openConnection() as HttpURLConnection
        try {
            connection.requestMethod = request.method.name
            connection.connectTimeout = TIMEOUT_MILLIS
            connection.readTimeout = TIMEOUT_MILLIS
            connection.useCaches = false
            request.headers.forEach { (name, value) -> connection.setRequestProperty(name, value) }
            request.body?.let { body ->
                connection.doOutput = true
                connection.outputStream.use { it.write(body) }
            }
            val statusCode = connection.responseCode
            val stream = if (statusCode in 200..299) connection.inputStream else connection.errorStream
            HttpResponse(statusCode, stream?.use { it.readBytes() } ?: ByteArray(0))
        } finally {
            connection.disconnect()
        }
    }

    override fun lines(request: HttpRequest): Flow<String> = flow {
        val connection = request.url.openConnection() as HttpURLConnection
        // A blocked read cannot be interrupted: closing the connection is what ends it once the collector is cancelled.
        val closer = requireNotNull(currentCoroutineContext()[Job]).invokeOnCompletion { connection.disconnect() }
        try {
            connection.requestMethod = request.method.name
            connection.connectTimeout = TIMEOUT_MILLIS
            connection.readTimeout = 0
            connection.useCaches = false
            request.headers.forEach { (name, value) -> connection.setRequestProperty(name, value) }
            val statusCode = connection.responseCode
            if (statusCode !in 200..299) {
                throw HttpStatusException(statusCode, connection.errorStream?.use { it.readBytes() } ?: ByteArray(0))
            }
            connection.inputStream.bufferedReader().use { reader ->
                while (true) emit(reader.readLine() ?: break)
            }
        } finally {
            closer.dispose()
            connection.disconnect()
        }
    }.flowOn(dispatcher)
}
