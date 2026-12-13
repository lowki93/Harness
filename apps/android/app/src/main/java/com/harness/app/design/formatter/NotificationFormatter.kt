package com.harness.app.design.formatter

import com.harness.app.R
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationType
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/** Turns notifications and the unread count into copy. Device names, a missing label and "Yesterday" are passed in already localized. */
internal object NotificationFormatter {

    fun title(item: NotificationItem): StringMessage = StringMessage(
        when (item.type) {
            NotificationType.NewSignIn -> R.string.notification_new_sign_in_title
            NotificationType.DeviceLoggedOut -> R.string.notification_device_logged_out_title
        },
    )

    /** "[device] signed in to your account." or "[device] was logged out from [actor]."; a `null` label reads as [unknownDevice]. */
    fun body(item: NotificationItem, unknownDevice: String): StringMessage = when (item.type) {
        NotificationType.NewSignIn ->
            StringMessage(R.string.notification_new_sign_in_body, listOf(item.deviceLabel ?: unknownDevice))
        NotificationType.DeviceLoggedOut ->
            StringMessage(R.string.notification_device_logged_out_body, listOf(item.deviceLabel ?: unknownDevice, item.actorDeviceLabel ?: unknownDevice))
    }

    /** The time of day today, [yesterday] the day before, else the day, in the user's locale and zone. */
    fun time(createdAt: Instant, now: Instant, zone: ZoneId, locale: Locale, yesterday: String): String {
        val day = createdAt.atZone(zone).toLocalDate()
        val today = now.atZone(zone).toLocalDate()
        return when (day) {
            today -> DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withLocale(locale).format(createdAt.atZone(zone))
            today.minusDays(1) -> yesterday
            else -> DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale).format(createdAt.atZone(zone))
        }
    }

    /** The count in the badge: hidden at 0 (`null`), "99+" above 99. */
    fun badge(unread: Int): String? = when {
        unread <= 0 -> null
        unread > MAX_BADGE -> "$MAX_BADGE+"
        else -> unread.toString()
    }

    /** The accessible name of the Notifications tab: "Notifications, N unread" when N > 0. */
    fun notificationsTab(unread: Int): StringMessage =
        if (unread > 0) StringMessage(R.string.tab_notifications_unread, listOf(unread)) else StringMessage(R.string.tab_notifications)

    fun error(error: AuthError): StringMessage =
        StringMessage(if (error == AuthError.TooManyAttempts) R.string.auth_error_too_many_attempts else R.string.auth_error_unexpected)
}

private const val MAX_BADGE = 99
