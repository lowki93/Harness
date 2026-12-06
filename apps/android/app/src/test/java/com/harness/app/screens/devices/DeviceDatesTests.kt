package com.harness.app.screens.devices

import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val utc = ZoneId.of("UTC")
private val now = Instant.parse("2026-12-06T10:00:00Z")

@RunWith(Enclosed::class)
class DeviceDatesTests {

    class IsToday {
        @Test
        fun givenAnInstantEarlierTheSameDay_thenIsToday() {
            assertTrue(isToday(Instant.parse("2026-12-06T00:00:01Z"), now, utc))
        }

        @Test
        fun givenAnInstantTheDayBefore_thenIsNotToday() {
            assertFalse(isToday(Instant.parse("2026-12-05T23:59:59Z"), now, utc))
        }

        @Test
        fun givenTheLocalZone_thenTheDayIsTheLocalDay() {
            val tokyo = ZoneId.of("Asia/Tokyo")

            assertTrue(isToday(Instant.parse("2026-12-06T16:00:00Z"), Instant.parse("2026-12-06T17:00:00Z"), tokyo))
            assertFalse(isToday(Instant.parse("2026-12-06T14:00:00Z"), Instant.parse("2026-12-06T17:00:00Z"), tokyo))
        }
    }

    class FormatDay {
        @Test
        fun givenAnEnglishLocale_thenFormatsTheDayWithoutTime() {
            assertEquals("Dec 5, 2026", formatDay(Instant.parse("2026-12-05T11:30:00Z"), utc, Locale.US))
        }

        @Test
        fun givenAFrenchLocale_thenFormatsTheDayTheFrenchWay() {
            assertEquals("5 déc. 2026", formatDay(Instant.parse("2026-12-05T11:30:00Z"), utc, Locale.FRANCE))
        }
    }
}
