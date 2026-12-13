package com.harness.app.core.services.network.notification

import com.harness.app.core.model.ChannelSwitches
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.services.network.HttpMethod
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class NotificationEndpointTests {

    class Notifications {
        @Test
        fun givenList_thenGetsTheNotificationsAuthenticated() {
            val endpoint = NotificationEndpoint.Notifications

            assertEquals("/v1/users/me/notifications", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }

        @Test
        fun givenMarkAllRead_thenPostsWithoutABodyAuthenticated() {
            val endpoint = NotificationEndpoint.MarkAllRead

            assertEquals("/v1/users/me/notifications/read", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }

    class Settings {
        @Test
        fun givenSettings_thenGetsTheMatrixAuthenticated() {
            val endpoint = NotificationEndpoint.Settings

            assertEquals("/v1/users/me/notification-settings", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }

        @Test
        fun givenUpdateSettings_thenPutsTheFullMatrixAuthenticated() {
            val endpoint = NotificationEndpoint.UpdateSettings(
                NotificationSettings(newSignIn = ChannelSwitches(email = true, push = false), deviceLoggedOut = ChannelSwitches(email = false, push = true)),
            )

            assertEquals("/v1/users/me/notification-settings", endpoint.path)
            assertEquals(HttpMethod.PUT, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            val expected = JsonObject(
                mapOf(
                    "newSignIn" to JsonObject(mapOf("email" to JsonPrimitive(true), "push" to JsonPrimitive(false))),
                    "deviceLoggedOut" to JsonObject(mapOf("email" to JsonPrimitive(false), "push" to JsonPrimitive(true))),
                ),
            )
            assertEquals(expected, Json.decodeFromString<JsonObject>(requireNotNull(endpoint.body).decodeToString()))
        }
    }

    class PushRegistration {
        @Test
        fun givenRegisterPush_thenPutsTheTokenAuthenticated() {
            val endpoint = NotificationEndpoint.RegisterPush("fcm_tok_123")

            assertEquals("/v1/users/me/push-registration", endpoint.path)
            assertEquals(HttpMethod.PUT, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            val expected = JsonObject(mapOf("token" to JsonPrimitive("fcm_tok_123")))
            assertEquals(expected, Json.decodeFromString<JsonObject>(requireNotNull(endpoint.body).decodeToString()))
        }

        @Test
        fun givenRegisterPush_whenPrinted_thenTheTokenNeverShows() {
            assertFalse(NotificationEndpoint.RegisterPush("fcm_tok_123").toString().contains("fcm_tok_123"))
        }

        @Test
        fun givenUnregisterPush_thenDeletesWithoutABodyAuthenticated() {
            val endpoint = NotificationEndpoint.UnregisterPush

            assertEquals("/v1/users/me/push-registration", endpoint.path)
            assertEquals(HttpMethod.DELETE, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }
}
