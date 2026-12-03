package com.harness.app.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class VerificationCodeTests {

    class Parsing {
        @Test
        fun givenExactlySixDigits_whenParsing_thenReturnsTheCode() {
            assertEquals("012345", VerificationCode.parse("012345")?.value)
        }

        @Test
        fun givenAnythingElse_whenParsing_thenReturnsNull() {
            for (input in listOf("", "12345", "1234567", "12345a", "12 456", "١٢٣٤٥٦", " 123456")) {
                assertNull(input, VerificationCode.parse(input))
            }
        }

        @Test
        fun givenACode_whenPrinted_thenHidesTheDigits() {
            assertFalse(VerificationCode.parse("123456")!!.toString().contains("123456"))
            assertNotNull(VerificationCode.parse("123456"))
        }
    }

    class Typing {
        @Test
        fun givenAPastedText_whenSanitizing_thenKeepsDigitsOnly() {
            assertEquals("123456", VerificationCode.sanitize("12 34-56"))
            assertEquals("", VerificationCode.sanitize("abc"))
        }

        @Test
        fun givenMoreThanSixDigits_whenSanitizing_thenKeepsTheFirstSix() {
            assertEquals("123456", VerificationCode.sanitize("1234567890"))
        }
    }
}
