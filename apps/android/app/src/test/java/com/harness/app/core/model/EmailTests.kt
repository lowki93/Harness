package com.harness.app.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class EmailTests {

    class Parse {
        @Test
        fun givenValidShapes_whenParsing_thenKeepsThem() {
            for (input in listOf("a@b.co", "ada.lovelace+tag@mail.example.com", "o'neil@example.com")) {
                assertEquals(input, Email.parse(input)?.value)
            }
        }

        @Test
        fun givenSurroundingWhitespaceAndUppercase_whenParsing_thenTrimsAndLowerCases() {
            assertEquals("ada@example.com", Email.parse("  Ada@Example.COM \n")?.value)
        }

        @Test
        fun givenInvalidShapes_whenParsing_thenIsNull() {
            val inputs = listOf(
                "", "   ", "ada", "ada@", "@example.com", "ada@example", "a da@example.com", "ada@@example.com",
                "ada@exa mple.com", "a@b@c.co", "x@y.z", "a@b.c1", "ada..b@example.com", "a!b@example.com",
                "é@example.com", "ada@-x.com", ".ada@example.com", "ada.@example.com",
            )
            for (input in inputs) {
                assertNull("\"$input\" must be rejected", Email.parse(input))
            }
        }

        @Test
        fun givenTwoSpellings_whenParsing_thenAreEqual() {
            assertEquals(Email.parse("Ada@Example.com"), Email.parse("ada@example.com "))
        }
    }

    class Length {
        @Test
        fun given254Characters_whenParsing_thenIsValid() {
            val input = "a".repeat(254 - "@b.co".length) + "@b.co"

            assertNotNull(Email.parse(input))
        }

        @Test
        fun given255Characters_whenParsing_thenIsNull() {
            val input = "a".repeat(255 - "@b.co".length) + "@b.co"

            assertNull(Email.parse(input))
        }
    }
}
