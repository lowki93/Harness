package com.harness.app.screens.notifications

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationType
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.NotificationRepositoryMock
import com.harness.app.mock.repository.NotificationRepositoryMock.Call
import com.harness.app.mock.services.push.NotificationPermissionMock
import com.harness.app.mock.services.push.PushAvailabilityMock
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val unread = NotificationItem("n1", NotificationType.NewSignIn, "Chrome on macOS", null, Instant.parse("2026-12-06T14:02:00Z"), isRead = false)
private val read = NotificationItem("n2", NotificationType.DeviceLoggedOut, "iPhone", "Safari", Instant.parse("2026-12-06T09:15:00Z"), isRead = true)

@RunWith(Enclosed::class)
class NotificationsViewModelTests {

    class LiveChanges {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        private val allRead = NotificationFeed(listOf(unread.copy(isRead = true)), 0)

        @Test
        fun givenShown_whenAChangeArrives_thenListsTheNewItemMarkedNewAndMarksAllRead() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(read), 0))
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())
            viewModel.onShown()
            repository.feed = NotificationFeed(listOf(unread, read), 1)

            repository.notifyChanged()

            assertEquals(listOf(unread, read), viewModel.state.value.items)
            assertEquals(listOf(Call.MarkAllRead), repository.calls.filter { it == Call.MarkAllRead })
            assertEquals(0, repository.unreadCount.value)
        }

        @Test
        fun givenShown_whenTheEchoOfTheMarkReturnsAllRead_thenTheItemStaysMarkedNewAndNothingIsMarkedAgain() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread, read), 1))
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())
            viewModel.onShown()
            repository.feed = NotificationFeed(listOf(unread.copy(isRead = true), read), 0)

            repository.notifyChanged()

            assertEquals(listOf(unread, read), viewModel.state.value.items)
            assertEquals(1, repository.calls.count { it == Call.MarkAllRead })
            assertEquals(0, repository.unreadCount.value)
        }

        @Test
        fun givenAReadInFlight_whenAChangeArrives_thenReadsAgainAfterItListingTheNewItemAndMarkingRead() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(read), 0)).apply { gate = CompletableDeferred() }
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())
            viewModel.onShown()
            val firstGate = repository.gate!!
            repository.gate = null
            repository.feed = NotificationFeed(listOf(unread, read), 1)

            repository.notifyChanged()
            repository.notifyChanged()
            firstGate.complete(Unit)

            assertEquals(listOf(unread, read), viewModel.state.value.items)
            assertEquals(2, repository.calls.count { it == Call.Notifications })
            assertEquals(0, repository.unreadCount.value)
        }

        @Test
        fun givenHiddenThenShownAgain_thenTheEarlierMarkersAreGone() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread), 1))
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())
            viewModel.onShown()
            repository.feed = allRead

            viewModel.onHidden()
            viewModel.onShown()

            assertEquals(listOf(unread.copy(isRead = true)), viewModel.state.value.items)
        }

        @Test
        fun givenNotShown_whenAChangeArrives_thenNothingIsRead() = runTest {
            val repository = NotificationRepositoryMock()
            NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())

            repository.notifyChanged()

            assertEquals(listOf(Call.NotifyChanged), repository.calls)
        }
    }

    class Showing {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenNothingShownYet_thenIsLoadingWithNoItems() {
            val viewModel = NotificationsViewModel(NotificationRepositoryMock(), PushAvailabilityMock(), NotificationPermissionMock())

            assertTrue(viewModel.state.value.isLoading)
            assertTrue(viewModel.state.value.items.isEmpty())
            assertFalse(viewModel.state.value.isEmpty)
        }

        @Test
        fun givenTheCallInFlight_whenShown_thenIsStillLoading() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread), 1)).apply { gate = CompletableDeferred() }
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())

            viewModel.onShown()

            assertTrue(viewModel.state.value.isLoading)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenNotifications_whenShown_thenListsThemInOrderKeepingTheNewOnesMarked() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread, read), 1))
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())

            viewModel.onShown()

            assertEquals(listOf(unread, read), viewModel.state.value.items)
            assertFalse(viewModel.state.value.isLoading)
            assertFalse(viewModel.state.value.isEmpty)
        }

        @Test
        fun givenNoNotifications_whenShown_thenShowsTheEmptyState() = runTest {
            val viewModel = NotificationsViewModel(NotificationRepositoryMock(), PushAvailabilityMock(), NotificationPermissionMock())

            viewModel.onShown()

            assertTrue(viewModel.state.value.isEmpty)
            assertFalse(viewModel.state.value.isLoading)
        }
    }

    class MarkingRead {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenUnread_whenShown_thenMarksAllReadAfterReadingTheList() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread, read), 1))

            NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock()).onShown()

            assertEquals(listOf(Call.Notifications, Call.MarkAllRead), repository.calls)
            assertEquals(0, repository.unreadCount.value)
        }

        @Test
        fun givenNothingUnread_whenShown_thenDoesNotMarkAnything() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(read), 0))

            NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock()).onShown()

            assertEquals(listOf<Call>(Call.Notifications), repository.calls)
        }

        @Test
        fun givenTheMarkFails_whenShown_thenStillShowsTheListWithoutAnError() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread), 1), markReadError = AuthError.Transport)
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())

            viewModel.onShown()

            assertEquals(listOf(unread), viewModel.state.value.items)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenShownAgainAfterMarking_whenRefreshed_thenTheItemsAreReadNow() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread), 1))
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())
            viewModel.onShown()
            repository.feed = NotificationFeed(listOf(unread.copy(isRead = true)), 0)

            viewModel.onHidden()
            viewModel.onShown()

            assertTrue(viewModel.state.value.items.single().isRead)
        }
    }

    class Failing {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAFailure_whenShown_thenShowsTheErrorAndStopsLoading() = runTest {
            val viewModel = NotificationsViewModel(NotificationRepositoryMock(feedError = AuthError.Transport), PushAvailabilityMock(), NotificationPermissionMock())

            viewModel.onShown()

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertFalse(viewModel.state.value.isLoading)
            assertFalse(viewModel.state.value.isEmpty)
        }

        @Test
        fun givenAFailureAfterAList_whenShownAgain_thenKeepsTheListAndShowsTheError() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(read), 0))
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())
            viewModel.onShown()
            repository.feedError = AuthError.Transport

            viewModel.onShown()

            assertEquals(listOf(read), viewModel.state.value.items)
            assertEquals(AuthError.Transport, viewModel.state.value.error)
        }

        @Test
        fun givenARecoveryAfterAFailure_whenShownAgain_thenClearsTheError() = runTest {
            val repository = NotificationRepositoryMock(feedError = AuthError.Transport)
            val viewModel = NotificationsViewModel(repository, PushAvailabilityMock(), NotificationPermissionMock())
            viewModel.onShown()
            repository.feedError = null

            viewModel.onShown()

            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenTheSessionEnded_whenShown_thenShowsNoBanner() = runTest {
            val viewModel = NotificationsViewModel(NotificationRepositoryMock(feedError = AuthError.SessionExpired), PushAvailabilityMock(), NotificationPermissionMock())

            viewModel.onShown()

            assertNull(viewModel.state.value.error)
        }
    }

    class PermissionCard {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        private fun viewModel(
            push: PushAvailabilityMock = PushAvailabilityMock(),
            permission: NotificationPermissionMock = NotificationPermissionMock(),
        ) = NotificationsViewModel(NotificationRepositoryMock(), push, permission)

        @Test
        fun givenTheFirstVisitWithPushAndNoPermission_whenShown_thenShowsTheCard() = runTest {
            val viewModel = viewModel()

            viewModel.onShown()

            assertTrue(viewModel.state.value.showsPermissionCard)
        }

        @Test
        fun givenTheCardWasAnswered_whenShownAgain_thenDoesNotShowIt() = runTest {
            val permission = NotificationPermissionMock(hasAsked = true)
            val viewModel = viewModel(permission = permission)

            viewModel.onShown()

            assertFalse(viewModel.state.value.showsPermissionCard)
        }

        @Test
        fun givenThePermissionIsGranted_whenShown_thenDoesNotShowTheCard() = runTest {
            val viewModel = viewModel(permission = NotificationPermissionMock(granted = true))

            viewModel.onShown()

            assertFalse(viewModel.state.value.showsPermissionCard)
        }

        @Test
        fun givenPushIsUnavailable_whenShown_thenDoesNotShowTheCard() = runTest {
            val viewModel = viewModel(push = PushAvailabilityMock(isAvailable = false))

            viewModel.onShown()

            assertFalse(viewModel.state.value.showsPermissionCard)
        }

        @Test
        fun givenTheCardShown_whenAnswered_thenHidesItAndRemembersItWasAsked() = runTest {
            val permission = NotificationPermissionMock()
            val viewModel = viewModel(permission = permission)
            viewModel.onShown()

            viewModel.onPermissionCardAnswered()

            assertFalse(viewModel.state.value.showsPermissionCard)
            assertEquals(1, permission.asks)
        }

        @Test
        fun givenTheCardWasAnswered_whenTheTabShowsAgain_thenItStaysHidden() = runTest {
            val viewModel = viewModel()
            viewModel.onShown()
            viewModel.onPermissionCardAnswered()

            viewModel.onShown()

            assertFalse(viewModel.state.value.showsPermissionCard)
        }

        @Test
        fun givenTheCardShown_whenTheUserAllowsNotificationsInSystemSettings_thenItGoesAwayOnNextShow() = runTest {
            val permission = NotificationPermissionMock()
            val viewModel = viewModel(permission = permission)
            viewModel.onShown()

            permission.granted = true
            viewModel.onShown()

            assertFalse(viewModel.state.value.showsPermissionCard)
        }
    }
}
