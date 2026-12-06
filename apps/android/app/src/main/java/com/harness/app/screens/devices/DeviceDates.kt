package com.harness.app.screens.devices

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/** Day precision (ADR-0013): the API stores activity once a day, so a time of day would be false precision. */
internal fun isToday(instant: Instant, now: Instant, zone: ZoneId): Boolean =
    instant.atZone(zone).toLocalDate() == now.atZone(zone).toLocalDate()

/** The day in the user's locale and time zone, for example "Dec 5, 2026" or "5 déc. 2026". */
internal fun formatDay(instant: Instant, zone: ZoneId, locale: Locale): String =
    DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale).format(instant.atZone(zone))
