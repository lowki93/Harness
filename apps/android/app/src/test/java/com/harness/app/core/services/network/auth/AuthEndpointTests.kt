package com.harness.app.core.services.network.auth

import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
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

private val email = Email.parse("a@b.co")!!

private fun AuthEndpoint.jsonBody(): JsonObject = Json.decodeFromString(requireNotNull(body).decodeToString())

private val expectedCredentials = JsonObject(mapOf("email" to JsonPrimitive("a@b.co"), "password" to JsonPrimitive("secret123")))

@RunWith(Enclosed::class)
class AuthEndpointTests {

    class SignUp {
        private val endpoint = AuthEndpoint.SignUp(email, Password.new("secret123")!!)

        @Test
        fun givenSignUp_thenPostsCredentialsToV1() {
            assertEquals("/v1/auth/sign-up", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertEquals(expectedCredentials, endpoint.jsonBody())
        }

        @Test
        fun givenSignUp_thenIsPublic() {
            assertFalse(endpoint.requiresAuthentication)
            assertTrue(endpoint.headers.isEmpty())
        }

        @Test
        fun givenSignUp_whenPrinted_thenHidesThePassword() {
            assertFalse(endpoint.toString().contains("secret123"))
        }
    }

    class LogIn {
        private val endpoint = AuthEndpoint.LogIn(email, "secret123")

        @Test
        fun givenLogIn_thenPostsCredentialsToV1() {
            assertEquals("/v1/auth/log-in", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertEquals(expectedCredentials, endpoint.jsonBody())
        }

        @Test
        fun givenLogIn_thenIsPublic() {
            assertFalse(endpoint.requiresAuthentication)
            assertTrue(endpoint.headers.isEmpty())
        }

        @Test
        fun givenLogIn_whenPrinted_thenHidesThePassword() {
            assertFalse(endpoint.toString().contains("secret123"))
        }
    }

    class LogOut {
        @Test
        fun givenLogOut_thenPostsWithoutBodyAndRequiresAuthentication() {
            val endpoint = AuthEndpoint.LogOut

            assertEquals("/v1/auth/log-out", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.headers.isEmpty())
            assertTrue(endpoint.requiresAuthentication)
        }
    }
}
