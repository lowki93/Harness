package com.harness.app.screens.signedin

import com.harness.app.app.auth.AuthLink
import com.harness.app.app.main.AppLink
import com.harness.app.app.main.AppRoute
import com.harness.app.app.main.AppTab
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.Profile
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.User
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.app.TabSelectorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import com.harness.app.mock.repository.UserRepositoryMock
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class SignedInViewModelTests {

    class InitialState {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel by lazy {
            SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), NavigatorMock(), TabSelectorMock())
        }

        @Test
        fun givenSignedInUser_whenCreated_thenShowsItsEmailAndIsNotLoggingOut() {
            assertEquals("ada@example.com", viewModel.state.value.email)
            assertFalse(viewModel.state.value.isLoggingOut)
            assertNull(viewModel.state.value.status)
        }
    }

    class LogOut {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = AuthRepositoryMock()
        private val viewModel by lazy {
            SignedInViewModel(User("ada@example.com"), repository, UserRepositoryMock(), NavigatorMock(), TabSelectorMock())
        }

        @Test
        fun givenSignedInUser_whenLoggingOut_thenOnlyCallsTheRepository() = runTest {
            viewModel.logOut()

            assertEquals(listOf<Call>(Call.LogOut), repository.calls)
        }

        @Test
        fun givenLogOutInFlight_whenTappingAgain_thenIsLoggingOutAndDoesNothingMore() = runTest {
            repository.gate = CompletableDeferred()

            viewModel.logOut()
            viewModel.logOut()

            assertTrue(viewModel.state.value.isLoggingOut)
            assertEquals(1, repository.calls.size)
            repository.gate!!.complete(Unit)
        }
    }

    class Navigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()
        private val viewModel by lazy {
            SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), navigator, TabSelectorMock())
        }

        @Test
        fun givenSecurity_thenPushesTheSecurityRoute() {
            viewModel.security()

            assertEquals(listOf(AppRoute.Security), navigator.pushes)
        }
    }

    class NotificationsRow {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenNotifications_thenPushesTheNotificationSettingsRoute() {
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), navigator, TabSelectorMock())

            viewModel.notifications()

            assertEquals(listOf(AppRoute.NotificationSettings), navigator.pushes)
        }

        @Test
        fun givenAShownStatus_whenOpeningNotificationSettings_thenTheStatusGoesAway() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, navigator, TabSelectorMock())
            viewModel.onShown()

            viewModel.notifications()

            assertNull(viewModel.state.value.status)
        }
    }

    class EditProfileNavigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenEditProfile_thenPushesTheProfileRoute() {
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), navigator, TabSelectorMock())

            viewModel.editProfile()

            assertEquals(listOf(AppRoute.Profile), navigator.pushes)
        }

        @Test
        fun givenAShownStatus_whenOpeningTheProfile_thenTheStatusGoesAway() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, navigator, TabSelectorMock())
            viewModel.onShown()

            viewModel.editProfile()

            assertNull(viewModel.state.value.status)
        }
    }

    class ProfileCard {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenTheStoreIsEmpty_whenCreated_thenIsLoadingWithTheEmail() {
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), NavigatorMock(), TabSelectorMock())

            assertTrue(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.profile)
            assertEquals("ada@example.com", viewModel.state.value.email)
        }

        @Test
        fun givenAProfile_whenTheScreenIsShown_thenTheCardShowsItAndIsNotLoading() = runTest {
            val saved = Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg")
            val users = UserRepositoryMock(profile = saved)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())

            viewModel.onShown()

            assertEquals(saved, viewModel.state.value.profile)
            assertFalse(viewModel.state.value.isLoading)
        }

        @Test
        fun givenTheScreenIsShown_whenTheProfileIsRead_thenAsksTheRepositoryToRefreshUnlessLive() = runTest {
            val users = UserRepositoryMock()
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())

            viewModel.onShown()

            assertEquals(listOf<UserRepositoryMock.Call>(UserRepositoryMock.Call.RefreshProfileUnlessLive), users.calls)
        }

        @Test
        fun givenTheStreamIsLive_whenTheScreenIsShownAgain_thenNothingIsFetched() = runTest {
            val users = UserRepositoryMock(profile = Profile("ada@example.com", "ada", null, null))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())
            viewModel.onShown()
            users.isLive = true
            users.profile = Profile("ada@example.com", "other", null, null)

            viewModel.onShown()

            assertEquals("ada", viewModel.state.value.profile?.username)
        }

        @Test
        fun givenTheProfileChangedOnAnotherDevice_whenTheStoreChanges_thenTheCardShowsItWithNoAction() = runTest {
            val users = UserRepositoryMock()
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())

            users.profileStore.value = Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg")

            assertEquals("Ada Lovelace", viewModel.state.value.profile?.fullName)
            assertEquals("https://media.example.com/a.jpg", viewModel.state.value.profile?.avatarUrl)
            assertFalse(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.status)
        }

        @Test
        fun givenTheFirstReadFails_whenTheScreenIsShown_thenTheCardFallsBackToTheEmail() = runTest {
            val users = UserRepositoryMock(profileError = AuthError.Transport)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())

            viewModel.onShown()

            assertFalse(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.profile)
            assertEquals("ada@example.com", viewModel.state.value.email)
        }
    }

    class Status {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAPasswordChange_whenTheScreenIsShown_thenShowsPasswordChanged() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())

            viewModel.onShown()

            assertEquals(ChangeStatus.PasswordChanged, viewModel.state.value.status)
        }

        @Test
        fun givenAnEmailChange_whenTheScreenIsShown_thenShowsEmailChanged() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.EmailChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())

            viewModel.onShown()

            assertEquals(ChangeStatus.EmailChanged, viewModel.state.value.status)
        }

        @Test
        fun givenTheStatusWasConsumed_whenTheScreenIsShownAgain_thenTheStatusStaysAndIsNotConsumedTwice() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())
            viewModel.onShown()

            viewModel.onShown()

            assertEquals(ChangeStatus.PasswordChanged, viewModel.state.value.status)
            assertNull(users.consumeChangeStatus())
        }

        @Test
        fun givenAShownStatus_whenOpeningSecurity_thenTheStatusGoesAway() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())
            viewModel.onShown()

            viewModel.security()

            assertNull(viewModel.state.value.status)
        }
    }

    class EmailFollowsTheSession {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAConfirmedEmailChange_whenTheSessionStateChanges_thenShowsTheNewEmail() = runTest {
            val users = UserRepositoryMock(SessionState.SignedIn(User("ada@example.com")))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())

            users.states.value = SessionState.SignedIn(User("new@example.com"))

            assertEquals("new@example.com", viewModel.state.value.email)
        }

        @Test
        fun givenALoadedProfile_whenTheEmailChanges_thenKeepsTheProfileFieldsWithTheNewEmail() = runTest {
            val users = UserRepositoryMock(SessionState.SignedIn(User("ada@example.com")), profile = Profile("ada@example.com", "ada", "Ada", null))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())
            viewModel.onShown()

            users.states.value = SessionState.SignedIn(User("new@example.com"))

            assertEquals(Profile("new@example.com", "ada", "Ada", null), viewModel.state.value.profile)
        }

        @Test
        fun givenSignedOutState_whenItIsEmitted_thenKeepsTheLastEmail() = runTest {
            val users = UserRepositoryMock(SessionState.SignedIn(User("ada@example.com")))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock(), TabSelectorMock())

            users.states.value = SessionState.SignedOut

            assertEquals("ada@example.com", viewModel.state.value.email)
        }
    }

    class IncomingLink {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val auth = AuthRepositoryMock()
        private var users = UserRepositoryMock()
        private val navigator = NavigatorMock<AppRoute>()
        private val tabs = TabSelectorMock()
        private val viewModel by lazy { SignedInViewModel(User("ada@example.com"), auth, users, navigator, tabs) }

        @Test
        fun givenALink_whenItArrivesWhileAnotherTabIsShown_thenSelectsTheSettingsTab() {
            viewModel
            users.links.open(AppLink.ConfirmEmail("654321"))

            assertEquals(listOf(AppTab.Settings), tabs.selections)
        }

        @Test
        fun givenALinkThatMatchedNoEmailChange_whenItArrives_thenPopsToRootAndShowsTheLinkNotice() {
            viewModel
            users.links.open(AppLink.ConfirmEmail("654321"))

            assertEquals(1, navigator.popToRootCount)
            assertTrue(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenALinkOfTheOtherFlow_whenItArrives_thenPopsToRootAndShowsTheLinkNotice() {
            viewModel
            auth.links.open(AuthLink.VerifyEmail("654321"))

            assertEquals(1, navigator.popToRootCount)
            assertTrue(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenAMatchedLinkAndNoCodeScreen_whenItArrives_thenPushesConfirmEmailWhichKeepsTheCode() = runTest {
            users = UserRepositoryMock(pendingEmailChange = "new@example.com")
            viewModel
            users.links.open(AppLink.ConfirmEmail("654321"))

            assertEquals(listOf(AppRoute.ConfirmEmail), navigator.pushes)
            assertEquals(AppLink.ConfirmEmail("654321"), users.links.keptLinks.first())
        }

        @Test
        fun givenALinkOfAnotherFlowWhileConfirmEmailIsShown_whenItArrives_thenThePendingChangeAndTheStackAreUntouched() = runTest {
            users = UserRepositoryMock(pendingEmailChange = "new@example.com")
            navigator.current = AppRoute.ConfirmEmail
            val notices = mutableListOf<Unit>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { users.links.notices.collect { notices += it } }
            viewModel

            auth.links.open(AuthLink.VerifyEmail("654321"))

            assertEquals(0, navigator.popToRootCount)
            assertEquals(0, navigator.popCount)
            assertTrue(navigator.pushes.isEmpty())
            assertEquals(1, notices.size)
            assertEquals("new@example.com", users.pendingEmailChange)
            assertTrue(users.calls.none { it is UserRepositoryMock.Call.CancelEmailChange })
        }

        @Test
        fun givenAMalformedEmailChangeLinkAndNoCodeScreen_whenItArrives_thenPopsToRootAndShowsTheLinkNotice() {
            viewModel
            users.links.open(AppLink.Malformed)

            assertEquals(1, navigator.popToRootCount)
            assertTrue(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenAPushTap_whenItArrives_thenShowsTheNotificationsTabAndLeavesTheStackAlone() {
            viewModel
            users.links.open(AppLink.OpenNotifications)

            assertEquals(listOf(AppTab.Notifications), tabs.selections)
            assertEquals(0, navigator.popToRootCount)
            assertTrue(navigator.pushes.isEmpty())
            assertFalse(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenTheLinkNotice_whenOpeningAScreen_thenTheNoticeGoes() {
            viewModel
            users.links.open(AppLink.ConfirmEmail("654321"))

            viewModel.security()

            assertFalse(viewModel.state.value.showsLinkNotice)
        }
    }
}
