package com.harness.app.core.services.network.auth

import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.VerificationCode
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

    class Verify {
        private val endpoint = AuthEndpoint.Verify("vtok_abc123", VerificationCode.parse("123456")!!)

        @Test
        fun givenVerify_thenPostsTheTokenAndTheCodeToV1() {
            assertEquals("/v1/auth/verify", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertEquals(
                JsonObject(mapOf("verificationToken" to JsonPrimitive("vtok_abc123"), "code" to JsonPrimitive("123456"))),
                endpoint.jsonBody(),
            )
        }

        @Test
        fun givenVerify_thenIsPublic() {
            assertFalse(endpoint.requiresAuthentication)
            assertTrue(endpoint.headers.isEmpty())
        }

        @Test
        fun givenVerify_whenPrinted_thenHidesTheTokenAndTheCode() {
            assertFalse(endpoint.toString().contains("vtok_abc123"))
            assertFalse(endpoint.toString().contains("123456"))
        }
    }

    class ResendVerification {
        private val endpoint = AuthEndpoint.ResendVerification("vtok_abc123")

        @Test
        fun givenResend_thenPostsTheTokenToV1() {
            assertEquals("/v1/auth/verification/resend", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertEquals(JsonObject(mapOf("verificationToken" to JsonPrimitive("vtok_abc123"))), endpoint.jsonBody())
        }

        @Test
        fun givenResend_thenIsPublic() {
            assertFalse(endpoint.requiresAuthentication)
            assertTrue(endpoint.headers.isEmpty())
        }

        @Test
        fun givenResend_whenPrinted_thenHidesTheToken() {
            assertFalse(endpoint.toString().contains("vtok_abc123"))
        }
    }

    class RequestPasswordReset {
        private val endpoint = AuthEndpoint.RequestPasswordReset(email)

        @Test
        fun givenRequest_thenPostsTheEmailToV1() {
            assertEquals("/v1/auth/password-reset", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertEquals(JsonObject(mapOf("email" to JsonPrimitive("a@b.co"))), endpoint.jsonBody())
        }

        @Test
        fun givenRequest_thenIsPublic() {
            assertFalse(endpoint.requiresAuthentication)
            assertTrue(endpoint.headers.isEmpty())
        }
    }

    class ConfirmPasswordReset {
        private val endpoint = AuthEndpoint.ConfirmPasswordReset("rtok_abc123", VerificationCode.parse("123456")!!, Password.new("newsecret1")!!)

        @Test
        fun givenConfirm_thenPostsTheTokenTheCodeAndTheNewPasswordToV1() {
            assertEquals("/v1/auth/password-reset/confirm", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertEquals(
                JsonObject(
                    mapOf(
                        "resetToken" to JsonPrimitive("rtok_abc123"),
                        "code" to JsonPrimitive("123456"),
                        "newPassword" to JsonPrimitive("newsecret1"),
                    ),
                ),
                endpoint.jsonBody(),
            )
        }

        @Test
        fun givenConfirm_thenIsPublic() {
            assertFalse(endpoint.requiresAuthentication)
            assertTrue(endpoint.headers.isEmpty())
        }

        @Test
        fun givenConfirm_whenPrinted_thenHidesTheTokenTheCodeAndThePassword() {
            for (secret in listOf("rtok_abc123", "123456", "newsecret1")) {
                assertFalse(secret, endpoint.toString().contains(secret))
            }
        }
    }

    class SecondFactor {
        private val sendCode = AuthEndpoint.SendSecondFactorEmailCode("sftok_abc123")
        private val verifyCode = AuthEndpoint.VerifySecondFactorEmailCode("sftok_abc123", VerificationCode.parse("123456")!!)
        private val handoff = AuthEndpoint.Handoff("sftok_abc123", "hand_abc123")
        private val passkeyOptions = AuthEndpoint.PasskeyOptions("sftok_abc123")

        @Test
        fun givenPasskeyOptions_thenPostsTheTokenToV1Publicly() {
            assertEquals("/v1/auth/second-factor/passkey/options", passkeyOptions.path)
            assertEquals(HttpMethod.POST, passkeyOptions.method)
            assertFalse(passkeyOptions.requiresAuthentication)
            assertEquals(JsonObject(mapOf("secondFactorToken" to JsonPrimitive("sftok_abc123"))), passkeyOptions.jsonBody())
        }

        @Test
        fun givenSendEmailCode_thenPostsTheTokenToV1Publicly() {
            assertEquals("/v1/auth/second-factor/email-code", sendCode.path)
            assertEquals(HttpMethod.POST, sendCode.method)
            assertFalse(sendCode.requiresAuthentication)
            assertEquals(JsonObject(mapOf("secondFactorToken" to JsonPrimitive("sftok_abc123"))), sendCode.jsonBody())
        }

        @Test
        fun givenVerifyEmailCode_thenPostsTheTokenAndCodeToV1Publicly() {
            assertEquals("/v1/auth/second-factor/email-code/verify", verifyCode.path)
            assertEquals(HttpMethod.POST, verifyCode.method)
            assertFalse(verifyCode.requiresAuthentication)
            assertEquals(
                JsonObject(mapOf("secondFactorToken" to JsonPrimitive("sftok_abc123"), "code" to JsonPrimitive("123456"))),
                verifyCode.jsonBody(),
            )
        }

        @Test
        fun givenHandoff_thenPostsTheTokenAndTheHandoffCodeToV1Publicly() {
            assertEquals("/v1/auth/second-factor/handoff", handoff.path)
            assertEquals(HttpMethod.POST, handoff.method)
            assertFalse(handoff.requiresAuthentication)
            assertEquals(
                JsonObject(mapOf("secondFactorToken" to JsonPrimitive("sftok_abc123"), "handoffCode" to JsonPrimitive("hand_abc123"))),
                handoff.jsonBody(),
            )
        }

        @Test
        fun givenAnyOfThem_whenPrinted_thenHidesTheTokenTheCodeAndTheHandoffCode() {
            for (endpoint in listOf(sendCode, verifyCode, handoff)) {
                val printed = endpoint.toString()
                assertFalse(printed.contains("sftok_abc123"))
                assertFalse(printed.contains("123456"))
                assertFalse(printed.contains("hand_abc123"))
            }
        }
    }
}
