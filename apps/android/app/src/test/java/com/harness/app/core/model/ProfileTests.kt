package com.harness.app.core.model

import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class ProfileTests {

    class Initials {
        @Test
        fun givenAFullName_whenReadingInitials_thenUsesTheFirstLettersOfTheFirstTwoWordsUpperCased() {
            assertEquals("AK", Profile("ada@example.com", "ada", "ada king lovelace", null).initials)
        }

        @Test
        fun givenASingleWordFullName_whenReadingInitials_thenUsesOneLetter() {
            assertEquals("A", Profile("x@example.com", "kev", "ada", null).initials)
        }

        @Test
        fun givenNoFullName_whenReadingInitials_thenUsesTheFirstLetterOfTheUsername() {
            assertEquals("K", Profile("x@example.com", "kevin_b", null, null).initials)
        }

        @Test
        fun givenNeitherFullNameNorUsername_whenReadingInitials_thenUsesTheFirstLetterOfTheEmail() {
            assertEquals("A", Profile("ada@example.com", null, null, null).initials)
        }

        @Test
        fun givenExtraSpacesInTheFullName_whenReadingInitials_thenIgnoresThem() {
            assertEquals("AL", Profile("x@example.com", null, "  ada   lovelace ", null).initials)
        }
    }
}
