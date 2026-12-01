package com.harness.app.core.services.network.auth

import com.harness.app.core.model.Session
import org.junit.Assert.assertEquals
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
}
