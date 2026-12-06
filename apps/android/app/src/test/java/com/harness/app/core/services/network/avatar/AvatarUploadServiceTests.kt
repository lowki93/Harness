package com.harness.app.core.services.network.avatar

import com.harness.app.core.model.AuthError
import com.harness.app.core.services.network.HttpMethod
import com.harness.app.mock.services.network.HttpSessionMock
import java.io.IOException
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private const val UPLOAD_URL = "https://account.r2.cloudflarestorage.com/bucket/avatars/usr_1/0b9f.jpg?X-Amz-Expires=300&X-Amz-Signature=abc"

@RunWith(Enclosed::class)
class AvatarUploadServiceTests {

    class Put {
        private val bytes = byteArrayOf(1, 2, 3, 4)

        @Test
        fun givenAnUploadUrl_whenPutting_thenSendsTheRawBytesToItWithThePutMethod() = runTest {
            val session = HttpSessionMock(statusCode = 200)

            DefaultAvatarUploadService(session).put(UPLOAD_URL, "image/jpeg", bytes)

            val request = session.requests.single()
            assertEquals(UPLOAD_URL, request.url.toString())
            assertEquals(HttpMethod.PUT, request.method)
            assertArrayEquals(bytes, request.body)
        }

        @Test
        fun givenAContentType_whenPutting_thenSendsExactlyThatContentTypeAndNoAuthorization() = runTest {
            val session = HttpSessionMock(statusCode = 200)

            DefaultAvatarUploadService(session).put(UPLOAD_URL, "image/jpeg", bytes)

            val headers = session.requests.single().headers
            assertEquals("image/jpeg", headers["Content-Type"])
            assertFalse(headers.keys.any { it.equals("Authorization", ignoreCase = true) })
        }

        @Test
        fun givenARejectedUpload_whenPutting_thenThrowsAvatarNotUploaded() = runTest {
            val service = DefaultAvatarUploadService(HttpSessionMock(statusCode = 403, body = "<Error/>".toByteArray()))

            assertEquals(AuthError.AvatarNotUploaded, runCatching { service.put(UPLOAD_URL, "image/jpeg", bytes) }.exceptionOrNull())
        }

        @Test
        fun givenATransportFailure_whenPutting_thenThrowsTransport() = runTest {
            val service = DefaultAvatarUploadService(HttpSessionMock(Result.failure(IOException("offline"))))

            assertEquals(AuthError.Transport, runCatching { service.put(UPLOAD_URL, "image/jpeg", bytes) }.exceptionOrNull())
        }

        @Test
        fun givenAnUrlThatIsNotHttps_whenPutting_thenSendsNothingAndThrowsUnexpected() = runTest {
            val session = HttpSessionMock(statusCode = 200)

            val error = runCatching { DefaultAvatarUploadService(session).put("ftp://example.com/a", "image/jpeg", bytes) }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
            assertTrue(session.requests.isEmpty())
        }

        @Test
        fun givenAMalformedUrl_whenPutting_thenThrowsUnexpected() = runTest {
            val service = DefaultAvatarUploadService(HttpSessionMock(statusCode = 200))

            assertEquals(AuthError.Unexpected, runCatching { service.put("not a url", "image/jpeg", bytes) }.exceptionOrNull())
        }
    }
}
