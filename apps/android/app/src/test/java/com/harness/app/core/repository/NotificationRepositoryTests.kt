package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChannelSwitches
import com.harness.app.core.model.NotificationChannel
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.model.NotificationType
import com.harness.app.core.model.Session
import com.harness.app.mock.services.network.NotificationNetworkServiceMock
import com.harness.app.mock.services.network.NotificationNetworkServiceMock.Call
import com.harness.app.mock.services.storage.SessionStorageMock
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val storedSession = Session("tok_abc123", "ada@example.com")
private val item = NotificationItem("n1", NotificationType.NewSignIn, "Chrome on macOS", null, Instant.parse("2026-12-06T14:02:00Z"), isRead = false)
private val feed = NotificationFeed(listOf(item), unreadCount = 4)
private val matrix = NotificationSettings(ChannelSwitches(email = true, push = false), ChannelSwitches(email = false, push = true))

@RunWith(Enclosed::class)
class NotificationRepositoryTests {

    class Notifications {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenNothingRead_thenTheUnreadCountIsZero() {
            val repository = DefaultNotificationRepository(NotificationNetworkServiceMock(), storage)

            assertEquals(0, repository.unreadCount.value)
        }

        @Test
        fun givenAFeed_whenReadingTheList_thenReturnsItAndPublishesTheUnreadCount() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = DefaultNotificationRepository(service, storage)

            val read = repository.notifications()

            assertEquals(feed, read)
            assertEquals(4, repository.unreadCount.value)
            assertEquals(listOf<Call>(Call.Notifications), service.calls)
        }

        @Test
        fun givenATransportError_whenReadingTheList_thenThrowsItKeepsTheCountAndTheSession() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = DefaultNotificationRepository(service, storage)
            repository.notifications()
            val failing = DefaultNotificationRepository(
                NotificationNetworkServiceMock(feedResult = Result.failure(AuthError.Transport)),
                storage,
            )

            val error = runCatching { failing.notifications() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(4, repository.unreadCount.value)
            assertNotNull(storage.session)
        }
    }

    class MarkAllRead {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenUnread_whenMarkingAllRead_thenCallsTheServiceAndZeroesTheCount() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = DefaultNotificationRepository(service, storage)
            repository.notifications()

            repository.markAllRead()

            assertEquals(0, repository.unreadCount.value)
            assertEquals(listOf(Call.Notifications, Call.MarkAllRead), service.calls)
        }

        @Test
        fun givenAFailure_whenMarkingAllRead_thenThrowsItAndKeepsTheCount() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed), markReadResult = Result.failure(AuthError.Transport))
            val repository = DefaultNotificationRepository(service, storage)
            repository.notifications()

            val error = runCatching { repository.markAllRead() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(4, repository.unreadCount.value)
        }
    }

    class Settings {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenAMatrix_whenReadingSettings_thenReturnsIt() = runTest {
            val repository = DefaultNotificationRepository(NotificationNetworkServiceMock(settingsResult = Result.success(matrix)), storage)

            assertEquals(matrix, repository.settings())
        }

        @Test
        fun givenAMatrix_whenUpdatingSettings_thenSendsItAndReturnsTheSavedOne() = runTest {
            val saved = matrix.with(NotificationType.NewSignIn, NotificationChannel.Push, true)
            val service = NotificationNetworkServiceMock(updateResult = Result.success(saved))
            val repository = DefaultNotificationRepository(service, storage)

            val result = repository.updateSettings(matrix)

            assertEquals(saved, result)
            assertEquals(listOf<Call>(Call.UpdateSettings(matrix)), service.calls)
        }
    }

    class EndedSession {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenAnExpiredSession_whenReadingTheList_thenThrowsItAndClearsTheSession() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.failure(AuthError.SessionExpired))
            val repository = DefaultNotificationRepository(service, storage)

            val error = runCatching { repository.notifications() }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
        }

        @Test
        fun givenARejectedToken_whenSavingSettings_thenThrowsItAndClearsTheSession() = runTest {
            val service = NotificationNetworkServiceMock(updateResult = Result.failure(AuthError.SignedOut))
            val repository = DefaultNotificationRepository(service, storage)

            val error = runCatching { repository.updateSettings(matrix) }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
        }

        @Test
        fun givenAnotherSessionSignedInMeanwhile_whenTheOldOneIsRejected_thenTheNewSessionIsKept() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.failure(AuthError.SignedOut))
            val repository = DefaultNotificationRepository(service, storage)
            service.gate = CompletableDeferred()
            val pending = async { runCatching { repository.notifications() } }
            yield()

            storage.save(Session("tok_new", "grace@example.com"))
            service.gate!!.complete(Unit)
            pending.await()

            assertEquals("grace@example.com", storage.session?.email)
        }
    }

    class Reset {
        @Test
        fun givenAnUnreadCount_whenReset_thenItIsZero() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = DefaultNotificationRepository(service, SessionStorageMock(storedSession))
            repository.notifications()

            repository.reset()

            assertEquals(0, repository.unreadCount.value)
        }
    }
}
