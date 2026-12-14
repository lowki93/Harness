package com.harness.app.core.services.network.notification

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChannelSwitches
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.model.NotificationType
import com.harness.app.core.services.network.ApiError
import com.harness.app.mock.fixtures.fixture
import com.harness.app.mock.services.network.ApiClientMock
import java.io.IOException
import java.time.Instant
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val json = Json { ignoreUnknownKeys = true }
private val matrix = NotificationSettings(ChannelSwitches(email = true, push = false), ChannelSwitches(email = false, push = true))

@RunWith(Enclosed::class)
class NotificationNetworkServiceTests {

    class Notifications {
        @Test
        fun givenTheFixture_whenListing_thenMapsTheItemsInOrderAndTheUnreadCount() = runTest {
            val apiClient = ApiClientMock(fixture("notifications.json"))

            val feed = DefaultNotificationNetworkService(apiClient, json).notifications()

            assertEquals(
                listOf(
                    NotificationItem("6f1c1a52-2b7e-4a0e-9d0a-1d6f0c1b7a01", NotificationType.NewSignIn, "Chrome on macOS", null, Instant.parse("2026-12-06T14:02:00Z"), false),
                    NotificationItem("6f1c1a52-2b7e-4a0e-9d0a-1d6f0c1b7a02", NotificationType.DeviceLoggedOut, "Harness app on iPhone", "Safari on macOS", Instant.parse("2026-12-06T09:15:00Z"), true),
                    NotificationItem("6f1c1a52-2b7e-4a0e-9d0a-1d6f0c1b7a03", NotificationType.NewSignIn, null, null, Instant.parse("2026-12-05T10:00:00Z"), true),
                ),
                feed.items,
            )
            assertEquals(3, feed.unreadCount)
            assertEquals(NotificationEndpoint.Notifications, apiClient.endpoints.single())
        }

        @Test
        fun givenMalformedBody_whenListing_thenThrowsUnexpected() = runTest {
            val service = DefaultNotificationNetworkService(ApiClientMock("not json".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.notifications() }.exceptionOrNull())
        }

        @Test
        fun givenAnUnparsableDate_whenListing_thenThrowsUnexpected() = runTest {
            val body = """{"items":[{"id":"n","type":"new_sign_in","deviceLabel":null,"actorDeviceLabel":null,"createdAt":"yesterday","read":false}],"unreadCount":1}"""
            val service = DefaultNotificationNetworkService(ApiClientMock(body.toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.notifications() }.exceptionOrNull())
        }
    }

    class MarkAllRead {
        @Test
        fun givenMarkAllRead_thenPostsTheReadEndpoint() = runTest {
            val apiClient = ApiClientMock()

            DefaultNotificationNetworkService(apiClient, json).markAllRead()

            assertEquals(NotificationEndpoint.MarkAllRead, apiClient.endpoints.single())
        }
    }

    class Settings {
        @Test
        fun givenTheFixture_whenReadingSettings_thenMapsTheMatrix() = runTest {
            val apiClient = ApiClientMock(fixture("notification-settings.json"))

            val settings = DefaultNotificationNetworkService(apiClient, json).settings()

            assertEquals(matrix, settings)
            assertEquals(NotificationEndpoint.Settings, apiClient.endpoints.single())
        }

        @Test
        fun givenAMatrix_whenUpdating_thenSendsItAndReturnsTheSavedOne() = runTest {
            val apiClient = ApiClientMock(fixture("notification-settings.json"))

            val saved = DefaultNotificationNetworkService(apiClient, json).updateSettings(matrix)

            assertEquals(matrix, saved)
            val sent = apiClient.endpoints.single() as NotificationEndpoint.UpdateSettings
            assertEquals(matrix, sent.settings)
        }

        @Test
        fun givenMalformedBody_whenReadingSettings_thenThrowsUnexpected() = runTest {
            val service = DefaultNotificationNetworkService(ApiClientMock("{}".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.settings() }.exceptionOrNull())
        }
    }

    class Failures {
        private fun failing(error: ApiError) = DefaultNotificationNetworkService(ApiClientMock(Result.failure(error)), json)

        @Test
        fun givenAnExpiredSession_whenListing_thenThrowsSessionExpired() = runTest {
            val service = failing(ApiError.HttpStatus(401, "session_expired"))

            assertEquals(AuthError.SessionExpired, runCatching { service.notifications() }.exceptionOrNull())
        }

        @Test
        fun givenAnyOther401_whenListing_thenThrowsSignedOut() = runTest {
            val service = failing(ApiError.HttpStatus(401, "unauthenticated"))

            assertEquals(AuthError.SignedOut, runCatching { service.notifications() }.exceptionOrNull())
        }

        @Test
        fun givenAnInvalidMatrix_whenUpdating_thenThrowsInvalidInput() = runTest {
            val service = failing(ApiError.HttpStatus(400, "invalid_input"))

            assertEquals(AuthError.InvalidInput, runCatching { service.updateSettings(matrix) }.exceptionOrNull())
        }

        @Test
        fun givenNoNetwork_whenMarkingRead_thenThrowsTransport() = runTest {
            val service = failing(ApiError.Transport(IOException("offline")))

            assertEquals(AuthError.Transport, runCatching { service.markAllRead() }.exceptionOrNull())
        }
    }

    class PushRegistration {
        @Test
        fun givenAToken_whenRegistering_thenPutsItToTheRegistrationEndpoint() = runTest {
            val apiClient = ApiClientMock()

            DefaultNotificationNetworkService(apiClient, json).registerPush("fcm_tok_123")

            assertEquals("fcm_tok_123", (apiClient.endpoints.single() as NotificationEndpoint.RegisterPush).token)
        }

        @Test
        fun givenUnregister_thenDeletesTheRegistration() = runTest {
            val apiClient = ApiClientMock()

            DefaultNotificationNetworkService(apiClient, json).unregisterPush()

            assertEquals(NotificationEndpoint.UnregisterPush, apiClient.endpoints.single())
        }

        @Test
        fun givenARejectedToken_whenRegistering_thenThrowsSignedOut() = runTest {
            val service = DefaultNotificationNetworkService(ApiClientMock(Result.failure(ApiError.HttpStatus(401, "unauthenticated"))), json)

            assertEquals(AuthError.SignedOut, runCatching { service.registerPush("t") }.exceptionOrNull())
        }

        @Test
        fun givenNoNetwork_whenUnregistering_thenThrowsTransport() = runTest {
            val service = DefaultNotificationNetworkService(ApiClientMock(Result.failure(ApiError.Transport(IOException("offline")))), json)

            assertEquals(AuthError.Transport, runCatching { service.unregisterPush() }.exceptionOrNull())
        }
    }
}
