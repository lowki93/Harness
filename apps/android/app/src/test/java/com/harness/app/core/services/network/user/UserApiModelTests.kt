package com.harness.app.core.services.network.user

import com.harness.app.core.model.User
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class UserApiModelTests {

    class UserMapping {
        @Test
        fun givenUserApiModel_whenMapping_thenKeepsTheEmail() {
            assertEquals(User("ada@example.com"), UserApiModel(email = "ada@example.com").toModel())
        }
    }
}
