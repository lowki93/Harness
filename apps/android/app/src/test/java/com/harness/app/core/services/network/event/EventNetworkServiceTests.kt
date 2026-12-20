package com.harness.app.core.services.network.event

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Profile
import com.harness.app.core.model.ProfileStreamEvent
import com.harness.app.core.services.network.ApiError
import com.harness.app.mock.fixtures.fixture
import com.harness.app.mock.services.network.ApiClientMock
import java.io.IOException
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertTrue
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val json = Json { ignoreUnknownKeys = true }

private fun errorCode(name: String): String = Json.decodeFromString<Map<String, String>>(fixture(name).decodeToString()).getValue("code")

@RunWith(Enclosed::class)
class EventNetworkServiceTests {

    class ProfileEvents {
        private val data = fixture("me.json").decodeToString()

        @Test
        fun givenProfileEventsAndPings_whenFollowing_thenEmitsOneProfilePerProfileEventAndAsksForTheStream() = runTest {
            val apiClient = ApiClientMock().apply {
                linesFlow = flowOf(": ping", "", "event: profile", "data: $data", "", ": ping", "event: profile", "data: $data")
            }

            val events = DefaultEventNetworkService(apiClient, json).profileEvents().toList()

            val expected = ProfileStreamEvent.Profile(Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/avatars/usr_1/photo.jpg"))
            assertEquals(listOf(expected, expected), events)
            assertEquals(EventEndpoint.Events, apiClient.endpoints.single())
        }

        @Test
        fun givenANotificationsEvent_whenFollowing_thenEmitsNotificationsChangedBetweenProfiles() = runTest {
            val apiClient = ApiClientMock().apply {
                linesFlow = flowOf("event: profile", "data: $data", "", "event: notifications", "data: {}", "")
            }

            val events = DefaultEventNetworkService(apiClient, json).profileEvents().toList()

            assertEquals(2, events.size)
            assertTrue(events[0] is ProfileStreamEvent.Profile)
            assertEquals(ProfileStreamEvent.NotificationsChanged, events[1])
        }

        @Test
        fun givenAnotherEventName_whenFollowing_thenIgnoresIt() = runTest {
            val apiClient = ApiClientMock().apply { linesFlow = flowOf("event: other", "data: $data") }

            assertEquals(emptyList<ProfileStreamEvent>(), DefaultEventNetworkService(apiClient, json).profileEvents().toList())
        }

        @Test
        fun givenAMalformedEvent_whenFollowing_thenFailsWithUnexpected() = runTest {
            val apiClient = ApiClientMock().apply { linesFlow = flowOf("event: profile", "data: not json") }

            val error = runCatching { DefaultEventNetworkService(apiClient, json).profileEvents().toList() }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }

        @Test
        fun givenEach401_whenFollowing_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val cases = listOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
                ApiError.HttpStatus(401, null) to AuthError.SignedOut,
            )
            cases.forEach { (apiError, expected) ->
                val apiClient = ApiClientMock().apply { linesFlow = flow { throw apiError } }

                val error = runCatching { DefaultEventNetworkService(apiClient, json).profileEvents().toList() }.exceptionOrNull()

                assertEquals(expected, error)
            }
        }

        @Test
        fun givenATransportFailure_whenFollowing_thenFailsWithTransport() = runTest {
            val apiClient = ApiClientMock().apply { linesFlow = flow { throw ApiError.Transport(IOException("reset")) } }

            val error = runCatching { DefaultEventNetworkService(apiClient, json).profileEvents().toList() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
        }
    }
}
