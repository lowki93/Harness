package com.harness.app.core.services.network.user

import com.harness.app.core.model.User
import org.junit.Assert.assertEquals
import org.junit.Test

class UserApiModelTests {
    @Test
    fun givenUserApiModel_whenMapping_thenKeepsTheEmail() {
        assertEquals(User("ada@example.com"), UserApiModel(email = "ada@example.com").toModel())
    }
}
