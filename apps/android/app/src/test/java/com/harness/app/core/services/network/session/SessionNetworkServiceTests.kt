package com.harness.app.core.services.network.session

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Device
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

private fun errorCode(name: String): String = Json.decodeFromString<Map<String, String>>(fixture(name).decodeToString()).getValue("code")

@RunWith(Enclosed::class)
class SessionNetworkServiceTests {

    class Devices {
        @Test
        fun givenSessionsFixture_whenListingDevices_thenMapsThemInOrderAndSendsTheEndpoint() = runTest {
            val apiClient = ApiClientMock(fixture("sessions.json"))

            val devices = DefaultSessionNetworkService(apiClient, json).devices()

            assertEquals(
                listOf(
                    Device("ses_current", "Harness-Android", Instant.parse("2026-11-28T09:30:00Z"), Instant.parse("2026-12-06T08:00:00Z"), true),
                    Device("ses_other", null, Instant.parse("2026-11-12T10:00:00Z"), Instant.parse("2026-11-14T10:00:00Z"), false),
                ),
                devices,
            )
            assertEquals(SessionEndpoint.Sessions, apiClient.endpoints.single())
        }

        @Test
        fun givenMalformedBody_whenListingDevices_thenThrowsUnexpected() = runTest {
            val service = DefaultSessionNetworkService(ApiClientMock("not json".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.devices() }.exceptionOrNull())
        }

        @Test
        fun givenAnUnparsableDate_whenListingDevices_thenThrowsUnexpected() = runTest {
            val body = """{"sessions":[{"id":"a","label":null,"signedInAt":"yesterday","lastActiveAt":"today","current":true}]}"""
            val service = DefaultSessionNetworkService(ApiClientMock(body.toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.devices() }.exceptionOrNull())
        }
    }


    class LogOutDevices {
        @Test
        fun givenSuccess_whenLoggingOutOneDevice_thenSendsTheEndpointWithItsId() = runTest {
            val apiClient = ApiClientMock(ByteArray(0), statusCode = 204)

            DefaultSessionNetworkService(apiClient, json).logOutDevice("ses_other")

            assertEquals("/v1/sessions/ses_other/log-out", apiClient.endpoints.single().path)
        }

        @Test
        fun givenSuccess_whenLoggingOutOtherDevices_thenSendsTheEndpoint() = runTest {
            val apiClient = ApiClientMock(ByteArray(0), statusCode = 204)

            DefaultSessionNetworkService(apiClient, json).logOutOtherDevices()

            assertEquals(SessionEndpoint.LogOutOthers, apiClient.endpoints.single())
        }

        @Test
        fun givenEach401_whenAnyDeviceCall_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultSessionNetworkService(ApiClientMock(Result.failure(apiError)), json)

                assertEquals("$apiError", expected, runCatching { service.devices() }.exceptionOrNull())
                assertEquals("$apiError", expected, runCatching { service.logOutDevice("ses_other") }.exceptionOrNull())
                assertEquals("$apiError", expected, runCatching { service.logOutOtherDevices() }.exceptionOrNull())
            }
        }

        @Test
        fun givenTransportOrServerFailure_whenAnyDeviceCall_thenSurfacesWithoutSigningOut() = runTest {
            val transport = DefaultSessionNetworkService(ApiClientMock(Result.failure(ApiError.Transport(IOException("offline")))), json)
            val server = DefaultSessionNetworkService(ApiClientMock(Result.failure(ApiError.HttpStatus(500))), json)

            assertEquals(AuthError.Transport, runCatching { transport.logOutDevice("ses_other") }.exceptionOrNull())
            assertEquals(AuthError.Unexpected, runCatching { server.logOutOtherDevices() }.exceptionOrNull())
            assertEquals(AuthError.Unexpected, runCatching { server.devices() }.exceptionOrNull())
        }
    }
}
