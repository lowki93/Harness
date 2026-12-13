package com.harness.app.core.services.network.notification

import com.harness.app.core.model.ChannelSwitches
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.model.NotificationType
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class NotificationApiModelTests {

    class Feed {
        @Test
        fun givenANewSignIn_whenMapping_thenKeepsEveryField() {
            val api = NotificationApiModel("n1", "new_sign_in", "Chrome on macOS", null, "2026-12-06T14:02:00Z", false)

            assertEquals(
                NotificationItem("n1", NotificationType.NewSignIn, "Chrome on macOS", null, Instant.parse("2026-12-06T14:02:00Z"), isRead = false),
                api.toModel(),
            )
        }

        @Test
        fun givenADeviceLoggedOut_whenMapping_thenKeepsTheActorAndTheReadFlag() {
            val api = NotificationApiModel("n2", "device_logged_out", "iPhone", "Safari", "2026-12-06T09:15:00Z", true)

            assertEquals(
                NotificationItem("n2", NotificationType.DeviceLoggedOut, "iPhone", "Safari", Instant.parse("2026-12-06T09:15:00Z"), isRead = true),
                api.toModel(),
            )
        }

        @Test
        fun givenAnUnknownType_whenMapping_thenIsSkipped() {
            val api = NotificationListApiModel(
                items = listOf(
                    NotificationApiModel("n1", "something_new", null, null, "2026-12-06T14:02:00Z", false),
                    NotificationApiModel("n2", "new_sign_in", null, null, "2026-12-06T14:03:00Z", false),
                ),
                unreadCount = 2,
            )

            val feed = api.toModel()

            assertEquals(listOf("n2"), feed.items.map { it.id })
            assertEquals(2, feed.unreadCount)
        }
    }

    class Settings {
        private val settings = NotificationSettings(ChannelSwitches(email = true, push = false), ChannelSwitches(email = false, push = true))

        @Test
        fun givenAMatrix_whenMappingToTheApiAndBack_thenIsUnchanged() {
            assertEquals(settings, NotificationSettingsApiModel.from(settings).toModel())
        }

        @Test
        fun givenAMatrix_whenMappingToTheApi_thenUsesTheContractKeys() {
            val api = NotificationSettingsApiModel.from(settings)

            assertEquals(ChannelSwitchesApiModel(email = true, push = false), api.newSignIn)
            assertTrue(api.deviceLoggedOut.push)
        }
    }
}
