package com.harness.app.app.main

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.Profile
import com.harness.app.core.model.User
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.NotificationRepositoryMock
import com.harness.app.mock.repository.NotificationRepositoryMock.Call
import com.harness.app.mock.repository.UserRepositoryMock
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val user = User("ada@example.com")

@RunWith(Enclosed::class)
class AppTabsViewModelTests {

    class Selection {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel by lazy { AppTabsViewModel(user, UserRepositoryMock(), NotificationRepositoryMock()) }

        @Test
        fun givenCreated_thenOpensOnSettings() {
            assertEquals(AppTab.Settings, viewModel.state.value.selected)
        }

        @Test
        fun givenATabSelected_thenItIsShown() {
            viewModel.select(AppTab.Notifications)

            assertEquals(AppTab.Notifications, viewModel.state.value.selected)
        }
    }

    class Badge {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenCreated_thenResetsThenReadsTheUnreadCount() = runTest {
            val notifications = NotificationRepositoryMock(feed = NotificationFeed(emptyList(), 3))

            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)

            assertEquals(listOf(Call.Reset, Call.Notifications, Call.RegisterPush), notifications.calls)
            assertEquals(3, viewModel.state.value.unreadCount)
        }

        @Test
        fun givenAnotherScreenMarksAllRead_thenTheBadgeFollows() = runTest {
            val notifications = NotificationRepositoryMock(feed = NotificationFeed(emptyList(), 3))
            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)

            notifications.markAllRead()

            assertEquals(0, viewModel.state.value.unreadCount)
        }

        @Test
        fun givenTheListCannotBeRead_thenTheBadgeStaysAtZero() = runTest {
            val notifications = NotificationRepositoryMock(feedError = AuthError.Transport)

            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)

            assertEquals(0, viewModel.state.value.unreadCount)
        }

        @Test
        fun givenBackInTheForegroundOnSettings_thenRefreshesTheCount() = runTest {
            val notifications = NotificationRepositoryMock(feed = NotificationFeed(emptyList(), 1))
            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)
            notifications.feed = NotificationFeed(emptyList(), 5)

            viewModel.onForeground()

            assertEquals(5, viewModel.state.value.unreadCount)
        }

        @Test
        fun givenBackInTheForegroundOnNotifications_thenLeavesTheRefreshToTheScreen() = runTest {
            val notifications = NotificationRepositoryMock()
            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)
            viewModel.select(AppTab.Notifications)

            viewModel.onForeground()

            assertEquals(listOf(Call.Reset, Call.Notifications, Call.RegisterPush), notifications.calls)
        }
    }

    class LiveBadge {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAChangeWhileSettingsIsSelected_thenTheBadgeRefreshes() = runTest {
            val notifications = NotificationRepositoryMock(feed = NotificationFeed(emptyList(), 1))
            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)
            notifications.feed = NotificationFeed(emptyList(), 120)

            notifications.notifyChanged()

            assertEquals(120, viewModel.state.value.unreadCount)
        }

        @Test
        fun givenTwoBadgeReadsWhereTheEarlierAnswersLast_thenTheBadgeShowsTheLaterAnswer() = runTest {
            val notifications = NotificationRepositoryMock(feed = NotificationFeed(emptyList(), 5)).apply { gate = CompletableDeferred() }
            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)
            val firstGate = notifications.gate!!
            val secondGate = CompletableDeferred<Unit>()
            notifications.gate = secondGate
            notifications.feed = NotificationFeed(emptyList(), 0)
            notifications.notifyChanged()

            secondGate.complete(Unit)
            notifications.feed = NotificationFeed(emptyList(), 5)
            firstGate.complete(Unit)

            assertEquals(0, viewModel.state.value.unreadCount)
        }

        @Test
        fun givenAChangeWhileNotificationsIsSelected_thenNoBadgeRefreshRuns() = runTest {
            val notifications = NotificationRepositoryMock()
            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)
            viewModel.select(AppTab.Notifications)

            notifications.notifyChanged()

            assertEquals(listOf(Call.Reset, Call.Notifications, Call.RegisterPush, Call.NotifyChanged), notifications.calls)
        }
    }

    class Avatar {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenNoProfileYet_thenTheTabShowsTheEmailInitials() {
            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), NotificationRepositoryMock())

            assertEquals("A", viewModel.state.value.avatar.initials)
            assertNull(viewModel.state.value.avatar.avatarUrl)
        }

        @Test
        fun givenAProfileWithAPhoto_thenTheTabShowsIt() {
            val users = UserRepositoryMock().apply { profileStore.value = Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg") }

            val viewModel = AppTabsViewModel(user, users, NotificationRepositoryMock())

            assertEquals("AL", viewModel.state.value.avatar.initials)
            assertEquals("https://media.example.com/a.jpg", viewModel.state.value.avatar.avatarUrl)
        }

        @Test
        fun givenThePhotoChanges_thenTheTabFollowsLive() {
            val users = UserRepositoryMock()
            val viewModel = AppTabsViewModel(user, users, NotificationRepositoryMock())

            users.profileStore.value = Profile("ada@example.com", avatarUrl = "https://media.example.com/new.jpg")

            assertEquals("https://media.example.com/new.jpg", viewModel.state.value.avatar.avatarUrl)
        }

        @Test
        fun givenThePhotoIsRemoved_thenTheTabFallsBackToInitials() {
            val users = UserRepositoryMock().apply { profileStore.value = Profile("ada@example.com", avatarUrl = "https://media.example.com/a.jpg") }
            val viewModel = AppTabsViewModel(user, users, NotificationRepositoryMock())

            users.profileStore.value = Profile("ada@example.com")

            assertNull(viewModel.state.value.avatar.avatarUrl)
            assertEquals("A", viewModel.state.value.avatar.initials)
        }
    }

    class PushRegistration {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenASignedInFlowStarts_thenRegistersThePushTokenOnce() = runTest {
            val notifications = NotificationRepositoryMock()

            AppTabsViewModel(user, UserRepositoryMock(), notifications)

            assertEquals(1, notifications.calls.count { it == Call.RegisterPush })
        }

        @Test
        fun givenTheRegistrationFails_thenTheBadgeStillWorks() = runTest {
            val notifications = NotificationRepositoryMock(feed = NotificationFeed(emptyList(), 2), pushError = AuthError.Transport)

            val viewModel = AppTabsViewModel(user, UserRepositoryMock(), notifications)

            assertEquals(2, viewModel.state.value.unreadCount)
        }
    }
}
