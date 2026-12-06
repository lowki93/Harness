package com.harness.app.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class UsernameTests {

    class Parse {
        @Test
        fun givenMixedCase_whenParsing_thenLowerCasesIt() {
            assertEquals("kevin_b", Username.parse("Kevin_B")?.value)
        }

        @Test
        fun givenSurroundingWhitespace_whenParsing_thenTrimsIt() {
            assertEquals("kevin", Username.parse("  kevin \n")?.value)
        }

        @Test
        fun givenTheLengthBounds_whenParsing_thenAcceptsThreeAndTwenty() {
            assertEquals("abc", Username.parse("abc")?.value)
            assertEquals("a".repeat(20), Username.parse("a".repeat(20))?.value)
        }

        @Test
        fun givenTooShortOrTooLong_whenParsing_thenIsNull() {
            assertNull(Username.parse("ab"))
            assertNull(Username.parse("a".repeat(21)))
        }

        @Test
        fun givenAllowedCharacters_whenParsing_thenKeepsDashesDigitsAndUnderscores() {
            assertEquals("a-b_9", Username.parse("a-b_9")?.value)
        }

        @Test
        fun givenOtherCharacters_whenParsing_thenIsNull() {
            for (input in listOf("kev in", "kevin.b", "kévin", "kevin@b", "kevin!", "")) {
                assertNull(input, Username.parse(input))
            }
        }
    }
}
