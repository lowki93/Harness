package com.harness.app.design.formatter

import com.harness.app.R
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationType
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private fun item(type: NotificationType, device: String?, actor: String? = null) =
    NotificationItem("n", type, device, actor, Instant.parse("2026-12-06T14:02:00Z"), isRead = false)

@RunWith(Enclosed::class)
class NotificationFormatterTests {

    class Title {
        @Test
        fun givenANewSignIn_thenTheTitleIsNewSignIn() {
            assertEquals(StringMessage(R.string.notification_new_sign_in_title), NotificationFormatter.title(item(NotificationType.NewSignIn, "Chrome")))
        }

        @Test
        fun givenADeviceLoggedOut_thenTheTitleIsDeviceLoggedOut() {
            assertEquals(
                StringMessage(R.string.notification_device_logged_out_title),
                NotificationFormatter.title(item(NotificationType.DeviceLoggedOut, "iPhone", "Safari")),
            )
        }
    }

    class Body {
        @Test
        fun givenANewSignInOnADevice_thenNamesIt() {
            assertEquals(
                StringMessage(R.string.notification_new_sign_in_body, listOf("Chrome on macOS")),
                NotificationFormatter.body(item(NotificationType.NewSignIn, "Chrome on macOS"), unknownDevice = "Unknown device"),
            )
        }

        @Test
        fun givenANewSignInWithNoLabel_thenNamesTheUnknownDevice() {
            assertEquals(
                StringMessage(R.string.notification_new_sign_in_body, listOf("Unknown device")),
                NotificationFormatter.body(item(NotificationType.NewSignIn, null), unknownDevice = "Unknown device"),
            )
        }

        @Test
        fun givenADeviceLoggedOutByAnother_thenNamesBoth() {
            assertEquals(
                StringMessage(R.string.notification_device_logged_out_body, listOf("iPhone", "Safari")),
                NotificationFormatter.body(item(NotificationType.DeviceLoggedOut, "iPhone", "Safari"), unknownDevice = "Unknown device"),
            )
        }

        @Test
        fun givenADeviceLoggedOutWithNoLabels_thenNamesTheUnknownDeviceTwice() {
            assertEquals(
                StringMessage(R.string.notification_device_logged_out_body, listOf("Unknown device", "Unknown device")),
                NotificationFormatter.body(item(NotificationType.DeviceLoggedOut, null, null), unknownDevice = "Unknown device"),
            )
        }
    }

    class Time {
        private val now = Instant.parse("2026-12-06T18:00:00Z")
        private val zone = ZoneId.of("UTC")

        @Test
        fun givenToday_thenShowsTheTimeOfDay() {
            assertEquals("14:02", NotificationFormatter.time(Instant.parse("2026-12-06T14:02:00Z"), now, zone, Locale.FRANCE, yesterday = "Yesterday"))
        }

        @Test
        fun givenYesterday_thenShowsTheYesterdayLabel() {
            assertEquals("Yesterday", NotificationFormatter.time(Instant.parse("2026-12-05T23:59:00Z"), now, zone, Locale.US, yesterday = "Yesterday"))
        }

        @Test
        fun givenAnOlderDay_thenShowsTheDay() {
            assertEquals("Dec 1, 2026", NotificationFormatter.time(Instant.parse("2026-12-01T10:00:00Z"), now, zone, Locale.US, yesterday = "Yesterday"))
        }

        @Test
        fun givenTheUsersZone_thenTodayFollowsIt() {
            val tokyo = ZoneId.of("Asia/Tokyo")

            // 16:00 UTC on the 5th is 01:00 on the 6th in Tokyo: today there, yesterday in UTC.
            assertEquals("01:00", NotificationFormatter.time(Instant.parse("2026-12-05T16:00:00Z"), Instant.parse("2026-12-06T10:00:00Z"), tokyo, Locale.FRANCE, yesterday = "Yesterday"))
        }
    }

    class Badge {
        @Test
        fun givenNoUnread_thenThereIsNoBadge() {
            assertNull(NotificationFormatter.badge(0))
        }

        @Test
        fun givenSomeUnread_thenShowsTheCount() {
            assertEquals("7", NotificationFormatter.badge(7))
        }

        @Test
        fun givenExactlyNinetyNine_thenShowsIt() {
            assertEquals("99", NotificationFormatter.badge(99))
        }

        @Test
        fun givenMoreThanNinetyNine_thenShowsNinetyNinePlus() {
            assertEquals("99+", NotificationFormatter.badge(100))
        }
    }

    class TabLabel {
        @Test
        fun givenNoUnread_thenTheTabIsNamedNotifications() {
            assertEquals(StringMessage(R.string.tab_notifications), NotificationFormatter.notificationsTab(0))
        }

        @Test
        fun givenUnread_thenTheTabNamesTheCount() {
            assertEquals(StringMessage(R.string.tab_notifications_unread, listOf(2)), NotificationFormatter.notificationsTab(2))
        }
    }

    class Errors {
        @Test
        fun givenTooManyAttempts_thenSaysSo() {
            assertEquals(StringMessage(R.string.auth_error_too_many_attempts), NotificationFormatter.error(AuthError.TooManyAttempts))
        }

        @Test
        fun givenAnyOtherError_thenIsUnexpected() {
            assertEquals(StringMessage(R.string.auth_error_unexpected), NotificationFormatter.error(AuthError.Transport))
        }
    }
}
