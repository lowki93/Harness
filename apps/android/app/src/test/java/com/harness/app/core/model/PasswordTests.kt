package com.harness.app.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class PasswordTests {

    class SignUpRule {
        @Test
        fun givenTheSignUpRule_thenItIs8To128() {
            assertEquals(8, Password.MINIMUM_LENGTH)
            assertEquals(128, Password.MAXIMUM_LENGTH)
        }

        @Test
        fun givenLengthsAroundTheBounds_whenCreatingANewPassword_thenFollowsTheRule() {
            val expectations = mapOf(7 to false, 8 to true, 128 to true, 129 to false)
            for ((length, isValid) in expectations) {
                assertEquals("length $length", isValid, Password.new("a".repeat(length)) != null)
            }
        }

        @Test
        fun givenSurroundingSpaces_whenCreatingANewPassword_thenKeepsThemUntouched() {
            assertEquals(" Secret 123 ", Password.new(" Secret 123 ")?.value)
        }

        @Test
        fun givenMultiCodeUnitCharacters_whenCreatingANewPassword_thenCountsUtf16LikeTheApi() {
            // One emoji is two UTF-16 code units, as in the server's JS string length.
            assertNull(Password.new("😀".repeat(3) + "a"))
            assertNotNull(Password.new("😀".repeat(4)))
            assertNotNull(Password.new("😀".repeat(64)))
            assertNull(Password.new("😀".repeat(65)))
        }
    }

    class Printing {
        @Test
        fun givenPassword_whenPrinted_thenNeverShowsTheValue() {
            val password = Password.new("secret-value-123")!!

            assertFalse(password.toString().contains("secret-value-123"))
            assertFalse("$password".contains("secret-value-123"))
        }
    }
}
