package com.harness.app.design.formatter

/** The resend countdown as `m:ss` (AC9). */
internal object CountdownFormatter {
    fun format(seconds: Int): String = "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
}
