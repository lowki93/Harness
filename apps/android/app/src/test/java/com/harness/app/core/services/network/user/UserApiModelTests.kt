package com.harness.app.core.services.network.user

import com.harness.app.core.model.User
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

    class RequestModels {
        @Test
        fun givenChangePasswordApiModel_whenEncoding_thenUsesTheContractKeys() {
            val body = Json.encodeToString(ChangePasswordApiModel(currentPassword = "old-secret1", newPassword = "new-secret1"))

            assertEquals("""{"currentPassword":"old-secret1","newPassword":"new-secret1"}""", body)
        }

        @Test
        fun givenChangePasswordApiModel_whenPrinted_thenHidesBothPasswords() {
            val text = ChangePasswordApiModel(currentPassword = "old-secret1", newPassword = "new-secret1").toString()

            assertFalse(text.contains("old-secret1"))
            assertFalse(text.contains("new-secret1"))
        }

        @Test
        fun givenChangeEmailApiModel_whenEncodingAndPrinting_thenUsesTheContractKeysAndHidesThePassword() {
            val model = ChangeEmailApiModel(newEmail = "new@example.com", currentPassword = "old-secret1")

            assertEquals("""{"newEmail":"new@example.com","currentPassword":"old-secret1"}""", Json.encodeToString(model))
            assertFalse(model.toString().contains("old-secret1"))
        }

        @Test
        fun givenConfirmEmailChangeApiModel_whenEncodingAndPrinting_thenUsesTheContractKeysAndHidesTheCode() {
            val model = ConfirmEmailChangeApiModel(code = "123456")

            assertEquals("""{"code":"123456"}""", Json.encodeToString(model))
            assertFalse(model.toString().contains("123456"))
        }

        @Test
        fun givenDeleteUserApiModel_whenEncodingAndPrinting_thenUsesTheContractKeyAndHidesThePassword() {
            val model = DeleteUserApiModel(currentPassword = "old-secret1")

            assertEquals("""{"currentPassword":"old-secret1"}""", Json.encodeToString(model))
            assertFalse(model.toString().contains("old-secret1"))
        }
    }
}
