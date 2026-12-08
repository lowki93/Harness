package com.harness.app.core.services.network

import java.io.IOException
import java.net.HttpURLConnection
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal const val TIMEOUT_MILLIS = 10_000

/** Above the server's 25 s ping: a stream silent for this long is dead, and the read fails so the caller reconnects. */
internal const val STREAM_READ_TIMEOUT_MILLIS = 60_000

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
        val isClosed = AtomicBoolean(false)
        fun close() {
            if (isClosed.compareAndSet(false, true)) connection.disconnect()
        }
        try {
            coroutineScope {
                // A blocked read cannot be interrupted: closing the connection is what ends it, and it must happen as
                // soon as the collector is cancelled, not once the read returns. Unconfined runs it on the cancelling thread.
                val watcher = launch(Dispatchers.Unconfined) {
                    try {
                        awaitCancellation()
                    } finally {
                        close()
                    }
                }
                connection.requestMethod = request.method.name
                connection.connectTimeout = TIMEOUT_MILLIS
                connection.readTimeout = STREAM_READ_TIMEOUT_MILLIS
                connection.useCaches = false
                request.headers.forEach { (name, value) -> connection.setRequestProperty(name, value) }
                val statusCode = connection.responseCode
                if (statusCode !in 200..299) {
                    throw HttpStatusException(statusCode, connection.errorStream?.use { it.readBytes() } ?: ByteArray(0))
                }
                connection.inputStream.bufferedReader().use { reader ->
                    try {
                        while (true) emit(reader.readLine() ?: break)
                    } catch (error: IOException) {
                        // Closing the connection to cancel fails the blocked read: that is a cancellation, not a transport error.
                        coroutineContext.ensureActive()
                        throw error
                    } finally {
                        // Before the reader closes: closing a stream still open would wait for the rest of it.
                        close()
                    }
                }
                watcher.cancel()
            }
        } finally {
            close()
        }
    }.flowOn(dispatcher)
}
