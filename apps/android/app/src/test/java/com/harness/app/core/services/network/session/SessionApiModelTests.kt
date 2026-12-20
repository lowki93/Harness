package com.harness.app.core.services.network.session

import com.harness.app.core.model.Device
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SessionApiModelTests {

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
