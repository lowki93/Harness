package com.harness.app.core.services.network.user

import com.harness.app.core.model.Device
import com.harness.app.core.model.Profile
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.model.User
import com.harness.app.mock.fixtures.fixture
import java.time.Instant
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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

    class ProfileMapping {
        @Test
        fun givenFullUserApiModel_whenMappingToProfile_thenKeepsEveryField() {
            val model = UserApiModel("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg")

            assertEquals(Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg"), model.toProfile())
        }

        @Test
        fun givenOnlyAnEmail_whenMappingToProfile_thenTheOtherFieldsAreNull() {
            assertEquals(Profile("ada@example.com", null, null, null), UserApiModel(email = "ada@example.com").toProfile())
        }
    }

    class AvatarModels {
        @Test
        fun givenTheAvatarUploadFixture_whenDecodingAndMapping_thenKeepsTheUrlAndTheKey() {
            val model = Json.decodeFromString<AvatarUploadApiModel>(fixture("avatar-upload.json").decodeToString())

            assertEquals(
                AvatarUploadTicket(
                    uploadUrl = "https://account.r2.cloudflarestorage.com/avatars-bucket/avatars/usr_1/0b9f.jpg?X-Amz-Expires=300&X-Amz-Signature=abc",
                    key = "avatars/usr_1/0b9f.jpg",
                ),
                model.toModel(),
            )
        }

        @Test
        fun givenAvatarRequestModels_whenEncoding_thenUseTheContractKeys() {
            assertEquals(
                """{"contentType":"image/jpeg","contentLength":42}""",
                Json.encodeToString(AvatarUploadRequestApiModel("image/jpeg", 42)),
            )
            assertEquals("""{"key":"avatars/usr_1/a.jpg"}""", Json.encodeToString(ConfirmAvatarApiModel("avatars/usr_1/a.jpg")))
        }
    }

    class RequestModels {
        @Test
        fun givenUpdateProfileApiModel_whenEncoding_thenSendsBothKeysEvenWhenNull() {
            assertEquals(
                """{"username":"kevin_b","fullName":null}""",
                Json.encodeToString(UpdateProfileApiModel(username = "kevin_b", fullName = null)),
            )
        }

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

    class DeviceMapping {
        @Test
        fun givenSessionApiModel_whenMapping_thenKeepsEveryFieldAndParsesTheDates() {
            val model = SessionApiModel("ses_1", "Chrome on macOS", "2026-12-02T10:00:00.000Z", "2026-12-05T11:30:00.000Z", current = false)

            assertEquals(
                Device(
                    id = "ses_1",
                    label = "Chrome on macOS",
                    signedInAt = Instant.parse("2026-12-02T10:00:00Z"),
                    lastActiveAt = Instant.parse("2026-12-05T11:30:00Z"),
                    isCurrent = false,
                ),
                model.toModel(),
            )
        }

        @Test
        fun givenANullLabel_whenMapping_thenTheLabelStaysNull() {
            val model = SessionApiModel("ses_1", null, "2026-12-02T10:00:00Z", "2026-12-05T11:30:00Z", current = true)

            assertNull(model.toModel().label)
        }
    }

    class PasskeysMapping {
        @Test
        fun givenTwoPasskeys_whenMapping_thenTwoFactorIsOnWithTwoPasskeys() {
            val model = Json { ignoreUnknownKeys = true }.decodeFromString<PasskeysApiModel>(fixture("passkeys.json").decodeToString())

            assertEquals(TwoFactorStatus(passkeyCount = 2), model.toModel())
            assertTrue(model.toModel().isEnabled)
        }

        @Test
        fun givenNoPasskey_whenMapping_thenTwoFactorIsOff() {
            val model = Json { ignoreUnknownKeys = true }.decodeFromString<PasskeysApiModel>(fixture("passkeys-empty.json").decodeToString())

            assertEquals(TwoFactorStatus(passkeyCount = 0), model.toModel())
            assertFalse(model.toModel().isEnabled)
        }
    }
}
