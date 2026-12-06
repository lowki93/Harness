package com.harness.app.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class FullNameTests {

    class Parse {
        @Test
        fun givenAccentsSpacesAndOtherScripts_whenParsing_thenKeepsThemExactly() {
            for (input in listOf("Ada Lovelace", "José Núñez", "山田 太郎", "Ада Лавлейс")) {
                assertEquals(input, FullName.parse(input)?.value)
            }
        }

        @Test
        fun givenSurroundingWhitespace_whenParsing_thenTrimsIt() {
            assertEquals("Ada Lovelace", FullName.parse("  Ada Lovelace \n")?.value)
        }

        @Test
        fun givenFiftyCharacters_whenParsing_thenAccepts() {
            assertEquals("a".repeat(50), FullName.parse("a".repeat(50))?.value)
        }

        @Test
        fun givenMoreThanFiftyCharacters_whenParsing_thenIsNull() {
            assertNull(FullName.parse("a".repeat(51)))
        }

        @Test
        fun givenFiftyEmojiOfTwoUtf16Units_whenParsing_thenCountsCodePoints() {
            val fifty = "😀".repeat(50)

            assertEquals(fifty, FullName.parse(fifty)?.value)
            assertNull(FullName.parse(fifty + "😀"))
        }

        @Test
        fun givenBlank_whenParsing_thenIsNull() {
            assertNull(FullName.parse(""))
            assertNull(FullName.parse("   "))
        }
    }
}
