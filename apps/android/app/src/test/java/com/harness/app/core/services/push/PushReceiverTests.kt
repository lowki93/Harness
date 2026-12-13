package com.harness.app.core.services.push

import com.harness.app.core.model.NotificationType
import com.harness.app.mock.repository.NotificationRepositoryMock
import com.harness.app.mock.repository.NotificationRepositoryMock.Call
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PushReceiverTests {
    private val repository = NotificationRepositoryMock()
    private val shown = mutableListOf<PushMessage>()
    private val receiver = PushReceiver(repository) { shown += it }
    private val signIn = mapOf("notificationId" to "n1", "type" to "new_sign_in", "deviceLabel" to "Chrome on macOS")

    @Test
    fun givenNoSession_whenAPushArrives_thenNothingShowsAndNothingIsRequested() = runTest {
        repository.signedIn = false

        receiver.receive(signIn)

        assertTrue(shown.isEmpty())
        assertTrue(repository.calls.isEmpty())
    }

    @Test
    fun givenASession_whenAPushArrives_thenItShowsAndRefreshesTheCount() = runTest {
        receiver.receive(signIn)

        assertEquals(listOf(PushMessage("n1", NotificationType.NewSignIn, "Chrome on macOS", null)), shown)
        assertEquals(listOf<Call>(Call.RefreshUnreadCount), repository.calls)
    }

    @Test
    fun givenAnUnknownType_whenAPushArrives_thenNothingShows() = runTest {
        receiver.receive(mapOf("notificationId" to "n2", "type" to "something_new"))

        assertTrue(shown.isEmpty())
        assertTrue(repository.calls.isEmpty())
    }
}
