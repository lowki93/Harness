package com.harness.app.core.services.push

import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationType
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class PushMessageTests {

    class Parsing {
        @Test
        fun givenASignInMessage_whenParsing_thenReadsItsFields() {
            val message = PushMessage.parse(mapOf("notificationId" to "n1", "type" to "new_sign_in", "deviceLabel" to "Chrome on macOS"))

            assertEquals(PushMessage("n1", NotificationType.NewSignIn, "Chrome on macOS", null), message)
        }

        @Test
        fun givenALoggedOutMessage_whenParsing_thenReadsBothLabels() {
            val data = mapOf("notificationId" to "n2", "type" to "device_logged_out", "deviceLabel" to "iPhone", "actorDeviceLabel" to "Safari on macOS")

            assertEquals(PushMessage("n2", NotificationType.DeviceLoggedOut, "iPhone", "Safari on macOS"), PushMessage.parse(data))
        }

        @Test
        fun givenNoLabels_whenParsing_thenTheyAreNull() {
            val message = PushMessage.parse(mapOf("notificationId" to "n3", "type" to "new_sign_in"))

            assertEquals(PushMessage("n3", NotificationType.NewSignIn, null, null), message)
        }

        @Test
        fun givenAnUnknownType_whenParsing_thenIsIgnored() {
            assertNull(PushMessage.parse(mapOf("notificationId" to "n4", "type" to "something_new")))
        }

        @Test
        fun givenNoIdOrNoType_whenParsing_thenIsIgnored() {
            assertNull(PushMessage.parse(mapOf("type" to "new_sign_in")))
            assertNull(PushMessage.parse(mapOf("notificationId" to "n5")))
            assertNull(PushMessage.parse(emptyMap()))
        }

        @Test
        fun givenAMessage_whenReadAsAnItem_thenItIsUnreadAtThatTime() {
            val at = Instant.parse("2026-12-13T10:00:00Z")

            val item = PushMessage("n1", NotificationType.NewSignIn, "Chrome", null).toItem(at)

            assertEquals(NotificationItem("n1", NotificationType.NewSignIn, "Chrome", null, at, isRead = false), item)
        }
    }
}
