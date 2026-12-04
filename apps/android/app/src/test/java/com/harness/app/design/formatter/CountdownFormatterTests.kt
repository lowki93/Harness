package com.harness.app.design.formatter

import org.junit.Assert.assertEquals
import org.junit.Test

class CountdownFormatterTests {

    @Test
    fun givenSixtySeconds_whenFormatting_thenReadsOneMinute() {
        assertEquals("1:00", CountdownFormatter.format(60))
    }

    @Test
    fun givenFortyTwoSeconds_whenFormatting_thenPadsTheSeconds() {
        assertEquals("0:42", CountdownFormatter.format(42))
    }

    @Test
    fun givenSingleDigitAndZeroSeconds_whenFormatting_thenKeepsTwoDigits() {
        assertEquals("0:05", CountdownFormatter.format(5))
        assertEquals("0:00", CountdownFormatter.format(0))
    }
}
