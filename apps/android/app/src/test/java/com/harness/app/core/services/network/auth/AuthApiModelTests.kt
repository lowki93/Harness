package com.harness.app.core.services.network.auth

import com.harness.app.core.model.PendingSecondFactor
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class AuthApiModelTests {

    class SessionMapping {
        @Test
        fun givenSessionApiModel_whenMapping_thenKeepsTokenAndEmail() {
            val model = SessionApiModel(token = "tok_abc123", email = "ada@example.com")

            assertEquals(Session(token = "tok_abc123", email = "ada@example.com"), model.toModel())
        }
    }

    class VerificationMapping {
        @Test
        fun givenVerificationRequiredApiModel_whenMapping_thenKeepsEmailAndToken() {
            val model = VerificationRequiredApiModel(verificationToken = "vtok_abc123", email = "ada@example.com")

            assertEquals(PendingVerification(email = "ada@example.com", token = "vtok_abc123"), model.toModel())
        }

        @Test
        fun givenVerificationRequiredApiModel_whenPrinted_thenHidesTheToken() {
            val model = VerificationRequiredApiModel(verificationToken = "vtok_abc123", email = "ada@example.com")

            assertFalse(model.toString().contains("vtok_abc123"))
        }

        @Test
        fun givenVerifyApiModel_whenPrinted_thenHidesTheTokenAndTheCode() {
            val model = VerifyApiModel(verificationToken = "vtok_abc123", code = "123456")

            assertFalse(model.toString().contains("vtok_abc123"))
            assertFalse(model.toString().contains("123456"))
        }

        @Test
        fun givenPendingVerification_whenPrinted_thenHidesTheToken() {
            val pending = PendingVerification(email = "ada@example.com", token = "vtok_abc123")

            assertFalse(pending.toString().contains("vtok_abc123"))
        }
    }

    class SecondFactorMapping {
        @Test
        fun givenSecondFactorRequiredApiModel_whenMapping_thenKeepsTheToken() {
            assertEquals(PendingSecondFactor(token = "sftok_abc123"), SecondFactorRequiredApiModel("sftok_abc123").toModel())
        }

        @Test
        fun givenSecondFactorApiModels_whenPrinted_thenHideTheTokenTheCodeAndTheHandoffCode() {
            val models = listOf(
                SecondFactorRequiredApiModel("sftok_abc123"),
                SecondFactorTokenApiModel("sftok_abc123"),
                SecondFactorEmailCodeApiModel("sftok_abc123", "654321"),
                HandoffApiModel("sftok_abc123", "hand_abc123"),
            )
            for (model in models) {
                val printed = model.toString()
                assertFalse(printed.contains("sftok_abc123"))
                assertFalse(printed.contains("654321"))
                assertFalse(printed.contains("hand_abc123"))
            }
        }
    }
}
