package com.harness.app.screens.notifications

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationType
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.NotificationRepositoryMock
import com.harness.app.mock.repository.NotificationRepositoryMock.Call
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

    class Showing {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenNothingShownYet_thenIsLoadingWithNoItems() {
            val viewModel = NotificationsViewModel(NotificationRepositoryMock())

            assertTrue(viewModel.state.value.isLoading)
            assertTrue(viewModel.state.value.items.isEmpty())
            assertFalse(viewModel.state.value.isEmpty)
        }

        @Test
        fun givenTheCallInFlight_whenShown_thenIsStillLoading() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread), 1)).apply { gate = CompletableDeferred() }
            val viewModel = NotificationsViewModel(repository)

            viewModel.onShown()

            assertTrue(viewModel.state.value.isLoading)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenNotifications_whenShown_thenListsThemInOrderKeepingTheNewOnesMarked() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread, read), 1))
            val viewModel = NotificationsViewModel(repository)

            viewModel.onShown()

            assertEquals(listOf(unread, read), viewModel.state.value.items)
            assertFalse(viewModel.state.value.isLoading)
            assertFalse(viewModel.state.value.isEmpty)
        }

        @Test
        fun givenNoNotifications_whenShown_thenShowsTheEmptyState() = runTest {
            val viewModel = NotificationsViewModel(NotificationRepositoryMock())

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

            NotificationsViewModel(repository).onShown()

            assertEquals(listOf(Call.Notifications, Call.MarkAllRead), repository.calls)
            assertEquals(0, repository.unreadCount.value)
        }

        @Test
        fun givenNothingUnread_whenShown_thenDoesNotMarkAnything() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(read), 0))

            NotificationsViewModel(repository).onShown()

            assertEquals(listOf<Call>(Call.Notifications), repository.calls)
        }

        @Test
        fun givenTheMarkFails_whenShown_thenStillShowsTheListWithoutAnError() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread), 1), markReadError = AuthError.Transport)
            val viewModel = NotificationsViewModel(repository)

            viewModel.onShown()

            assertEquals(listOf(unread), viewModel.state.value.items)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenShownAgainAfterMarking_whenRefreshed_thenTheItemsAreReadNow() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(unread), 1))
            val viewModel = NotificationsViewModel(repository)
            viewModel.onShown()
            repository.feed = NotificationFeed(listOf(unread.copy(isRead = true)), 0)

            viewModel.onShown()

            assertTrue(viewModel.state.value.items.single().isRead)
        }
    }

    class Failing {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAFailure_whenShown_thenShowsTheErrorAndStopsLoading() = runTest {
            val viewModel = NotificationsViewModel(NotificationRepositoryMock(feedError = AuthError.Transport))

            viewModel.onShown()

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertFalse(viewModel.state.value.isLoading)
            assertFalse(viewModel.state.value.isEmpty)
        }

        @Test
        fun givenAFailureAfterAList_whenShownAgain_thenKeepsTheListAndShowsTheError() = runTest {
            val repository = NotificationRepositoryMock(feed = NotificationFeed(listOf(read), 0))
            val viewModel = NotificationsViewModel(repository)
            viewModel.onShown()
            repository.feedError = AuthError.Transport

            viewModel.onShown()

            assertEquals(listOf(read), viewModel.state.value.items)
            assertEquals(AuthError.Transport, viewModel.state.value.error)
        }

        @Test
        fun givenARecoveryAfterAFailure_whenShownAgain_thenClearsTheError() = runTest {
            val repository = NotificationRepositoryMock(feedError = AuthError.Transport)
            val viewModel = NotificationsViewModel(repository)
            viewModel.onShown()
            repository.feedError = null

            viewModel.onShown()

            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenTheSessionEnded_whenShown_thenShowsNoBanner() = runTest {
            val viewModel = NotificationsViewModel(NotificationRepositoryMock(feedError = AuthError.SessionExpired))

            viewModel.onShown()

            assertNull(viewModel.state.value.error)
        }
    }
}
