package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChannelSwitches
import com.harness.app.core.model.NotificationChannel
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.model.NotificationType
import com.harness.app.core.model.Session
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.services.push.PushAvailability
import com.harness.app.mock.services.network.AvatarUploadServiceMock
import com.harness.app.mock.services.network.EventNetworkServiceMock
import com.harness.app.mock.services.network.NotificationNetworkServiceMock
import com.harness.app.mock.services.push.PushAvailabilityMock
import com.harness.app.mock.services.network.NotificationNetworkServiceMock.Call
import com.harness.app.mock.services.network.UserNetworkServiceMock
import com.harness.app.mock.services.storage.SessionStorageMock
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val storedSession = Session("tok_abc123", "ada@example.com")
private val item = NotificationItem("n1", NotificationType.NewSignIn, "Chrome on macOS", null, Instant.parse("2026-12-06T14:02:00Z"), isRead = false)
private val feed = NotificationFeed(listOf(item), unreadCount = 4)
private fun notificationRepository(
    service: NotificationNetworkServiceMock,
    storage: SessionStorageMock,
    users: UserRepository = DefaultUserRepository(UserNetworkServiceMock(), EventNetworkServiceMock(), storage, AvatarUploadServiceMock()),
    push: PushAvailability = PushAvailabilityMock(),
) = DefaultNotificationRepository(service, storage, users, push)

private val matrix = NotificationSettings(ChannelSwitches(email = true, push = false), ChannelSwitches(email = false, push = true))

@RunWith(Enclosed::class)
class NotificationRepositoryTests {

    class Notifications {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenNothingRead_thenTheUnreadCountIsZero() {
            val repository = notificationRepository(NotificationNetworkServiceMock(), storage)

            assertEquals(0, repository.unreadCount.value)
        }

        @Test
        fun givenAFeed_whenReadingTheList_thenReturnsItAndPublishesTheUnreadCount() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = notificationRepository(service, storage)

            val read = repository.notifications()

            assertEquals(feed, read)
            assertEquals(4, repository.unreadCount.value)
            assertEquals(listOf<Call>(Call.Notifications), service.calls)
        }

        @Test
        fun givenATransportError_whenReadingTheList_thenThrowsItKeepsTheCountAndTheSession() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = notificationRepository(service, storage)
            repository.notifications()
            service.feedResult = Result.failure(AuthError.Transport)

            val error = runCatching { repository.notifications() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(4, repository.unreadCount.value)
            assertNotNull(storage.session)
        }

        @Test
        fun givenAnAnswerHeldWhileAnotherSessionSignedIn_whenItArrives_thenTheCountStaysZero() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = notificationRepository(service, storage)
            service.gate = CompletableDeferred()
            val pending = async { repository.notifications() }
            yield()

            storage.save(Session("tok_new", "grace@example.com"))
            service.gate!!.complete(Unit)
            pending.await()

            assertEquals(0, repository.unreadCount.value)
        }
    }

    class MarkAllRead {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenUnread_whenMarkingAllRead_thenCallsTheServiceAndZeroesTheCount() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = notificationRepository(service, storage)
            repository.notifications()

            repository.markAllRead()

            assertEquals(0, repository.unreadCount.value)
            assertEquals(listOf(Call.Notifications, Call.MarkAllRead), service.calls)
        }

        @Test
        fun givenAFailure_whenMarkingAllRead_thenThrowsItAndKeepsTheCount() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed), markReadResult = Result.failure(AuthError.Transport))
            val repository = notificationRepository(service, storage)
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
            val repository = notificationRepository(NotificationNetworkServiceMock(settingsResult = Result.success(matrix)), storage)

            assertEquals(matrix, repository.settings())
        }

        @Test
        fun givenAMatrix_whenUpdatingSettings_thenSendsItAndReturnsTheSavedOne() = runTest {
            val saved = matrix.with(NotificationType.NewSignIn, NotificationChannel.Push, true)
            val service = NotificationNetworkServiceMock(updateResult = Result.success(saved))
            val repository = notificationRepository(service, storage)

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
            val repository = notificationRepository(service, storage)

            val error = runCatching { repository.notifications() }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
        }

        @Test
        fun givenAnExpiredSession_whenReadingTheList_thenTheSignOutReasonIsSessionExpired() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.failure(AuthError.SessionExpired))
            val users = DefaultUserRepository(UserNetworkServiceMock(), EventNetworkServiceMock(), storage, AvatarUploadServiceMock())
            val repository = notificationRepository(service, storage, users)

            runCatching { repository.notifications() }

            assertEquals(SignOutReason.SessionExpired, users.consumeSignOutReason())
        }

        @Test
        fun givenARejectedToken_whenSavingSettings_thenThrowsItAndClearsTheSession() = runTest {
            val service = NotificationNetworkServiceMock(updateResult = Result.failure(AuthError.SignedOut))
            val repository = notificationRepository(service, storage)

            val error = runCatching { repository.updateSettings(matrix) }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
        }

        @Test
        fun givenAnotherSessionSignedInMeanwhile_whenTheOldOneIsRejected_thenTheNewSessionIsKept() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.failure(AuthError.SignedOut))
            val repository = notificationRepository(service, storage)
            service.gate = CompletableDeferred()
            val pending = async { runCatching { repository.notifications() } }
            yield()

            storage.save(Session("tok_new", "grace@example.com"))
            service.gate!!.complete(Unit)
            pending.await()

            assertEquals("grace@example.com", storage.session?.email)
        }
    }

    class LateRejection {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenARejectionHeldWhileAnotherSessionSignedIn_whenItArrives_thenTheNewSessionsCountIsKept() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.failure(AuthError.SignedOut))
            val repository = notificationRepository(service, storage)
            service.gate = CompletableDeferred()
            val pending = async { runCatching { repository.notifications() } }
            yield()
            val held = service.gate!!
            storage.save(Session("tok_new", "grace@example.com"))
            service.gate = null
            service.feedResult = Result.success(feed)
            repository.notifications()

            held.complete(Unit)
            pending.await()

            assertEquals(4, repository.unreadCount.value)
        }
    }

    class PushReceipt {
        @Test
        fun givenAStoredSession_thenHasSession() = runTest {
            assertTrue(notificationRepository(NotificationNetworkServiceMock(), SessionStorageMock(storedSession)).hasSession())
        }

        @Test
        fun givenNoSession_thenHasNoSession() = runTest {
            assertFalse(notificationRepository(NotificationNetworkServiceMock(), SessionStorageMock()).hasSession())
        }

        @Test
        fun givenAStoredSession_whenRefreshingFromAPush_thenPublishesTheUnreadCount() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = notificationRepository(service, SessionStorageMock(storedSession))

            repository.refreshUnreadCount()

            assertEquals(4, repository.unreadCount.value)
        }

        @Test
        fun givenNoSession_whenRefreshingFromAPush_thenNoRequestAndTheGenerationIsUnchanged() = runTest {
            val storage = SessionStorageMock()
            val service = NotificationNetworkServiceMock(feedResult = Result.failure(AuthError.SignedOut))
            val repository = notificationRepository(service, storage)
            val before = storage.generation()

            repository.refreshUnreadCount()

            assertTrue(service.calls.isEmpty())
            assertEquals(before, storage.generation())
        }

        @Test
        fun givenALogInInFlight_whenAPushArrivesWhileSignedOut_thenTheLogInIsSaved() = runTest {
            val storage = SessionStorageMock()
            val service = NotificationNetworkServiceMock(feedResult = Result.failure(AuthError.SignedOut))
            val repository = notificationRepository(service, storage)
            val startedAt = storage.generation()

            repository.refreshUnreadCount()

            assertTrue(storage.save(Session("tok_new", "grace@example.com"), ifGenerationIs = startedAt))
        }
    }

    class Changes {
        @Test
        fun givenACollector_whenNotifyingChanged_thenItReceivesOneSignalPerCall() = runTest(UnconfinedTestDispatcher()) {
            val storage = SessionStorageMock(storedSession)
            val repository = notificationRepository(NotificationNetworkServiceMock(), storage)
            var signals = 0
            val collector = launch { repository.changes.collect { signals++ } }

            repository.notifyChanged()
            repository.notifyChanged()
            collector.cancel()

            assertEquals(2, signals)
        }
    }

    class Reset {
        @Test
        fun givenAnUnreadCount_whenReset_thenItIsZero() = runTest {
            val service = NotificationNetworkServiceMock(feedResult = Result.success(feed))
            val repository = notificationRepository(service, SessionStorageMock(storedSession))
            repository.notifications()

            repository.reset()

            assertEquals(0, repository.unreadCount.value)
        }
    }

    class PushRegistration {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenAvailablePush_whenRegistering_thenSendsTheCurrentToken() = runTest {
            val service = NotificationNetworkServiceMock()
            val repository = notificationRepository(service, storage, push = PushAvailabilityMock(token = "fcm_tok_1"))

            repository.registerPush()

            assertEquals(listOf<Call>(Call.RegisterPush("fcm_tok_1")), service.calls)
        }

        @Test
        fun givenUnavailablePush_whenRegistering_thenSendsNothing() = runTest {
            val service = NotificationNetworkServiceMock()
            val repository = notificationRepository(service, storage, push = PushAvailabilityMock(isAvailable = false))

            repository.registerPush()

            assertTrue(service.calls.isEmpty())
        }

        @Test
        fun givenNoTokenYet_whenRegistering_thenSendsNothing() = runTest {
            val service = NotificationNetworkServiceMock()
            val repository = notificationRepository(service, storage, push = PushAvailabilityMock(token = null))

            repository.registerPush()

            assertTrue(service.calls.isEmpty())
        }

        @Test
        fun givenARefreshedToken_whenRegistering_thenSendsIt() = runTest {
            val service = NotificationNetworkServiceMock()
            val repository = notificationRepository(service, storage, push = PushAvailabilityMock())

            repository.registerPush("fcm_tok_2")

            assertEquals(listOf<Call>(Call.RegisterPush("fcm_tok_2")), service.calls)
        }

        @Test
        fun givenNoSession_whenAnotherTokenArrives_thenSendsNothing() = runTest {
            val service = NotificationNetworkServiceMock()
            val repository = notificationRepository(service, SessionStorageMock(), push = PushAvailabilityMock())

            repository.registerPush("fcm_tok_2")

            assertTrue(service.calls.isEmpty())
        }

        @Test
        fun givenAFailure_whenRegistering_thenThrowsItAndKeepsTheSession() = runTest {
            val service = NotificationNetworkServiceMock(pushResult = Result.failure(AuthError.Transport))
            val repository = notificationRepository(service, storage, push = PushAvailabilityMock())

            val error = runCatching { repository.registerPush() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertNotNull(storage.session)
        }

        @Test
        fun givenARejectedToken_whenRegistering_thenThrowsItAndClearsTheSession() = runTest {
            val service = NotificationNetworkServiceMock(pushResult = Result.failure(AuthError.SignedOut))
            val repository = notificationRepository(service, storage, push = PushAvailabilityMock())

            val error = runCatching { repository.registerPush() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
        }

        @Test
        fun givenNoSession_whenARequestWithoutTokenIsRejected_thenTheGenerationIsUnchanged() = runTest {
            val emptyStorage = SessionStorageMock()
            val service = NotificationNetworkServiceMock(pushResult = Result.failure(AuthError.SignedOut))
            val repository = notificationRepository(service, emptyStorage, push = PushAvailabilityMock())
            val before = emptyStorage.generation()

            val error = runCatching { repository.registerPush() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertEquals(before, emptyStorage.generation())
        }

        @Test
        fun givenAnExpiredSession_whenUnregistering_thenTheSessionAndTheSignOutReasonAreUntouched() = runTest {
            val service = NotificationNetworkServiceMock(unregisterResult = Result.failure(AuthError.SessionExpired))
            val users = DefaultUserRepository(UserNetworkServiceMock(), EventNetworkServiceMock(), storage, AvatarUploadServiceMock())
            val repository = notificationRepository(service, storage, users, PushAvailabilityMock())

            runCatching { repository.unregisterPush() }

            assertNull(users.consumeSignOutReason())
            assertNotNull(storage.session)
        }

        @Test
        fun givenUnavailablePush_whenUnregistering_thenSendsNothing() = runTest {
            val service = NotificationNetworkServiceMock()
            val repository = notificationRepository(service, storage, push = PushAvailabilityMock(isAvailable = false))

            repository.unregisterPush()

            assertTrue(service.calls.isEmpty())
        }

        @Test
        fun givenARegistration_whenUnregistering_thenDeletesIt() = runTest {
            val service = NotificationNetworkServiceMock()
            val repository = notificationRepository(service, storage, push = PushAvailabilityMock())

            repository.unregisterPush()

            assertEquals(listOf<Call>(Call.UnregisterPush), service.calls)
        }
    }
}
