package com.harness.app.screens.signedin

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.Profile
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.User
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import com.harness.app.mock.repository.UserRepositoryMock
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

@RunWith(Enclosed::class)
class SignedInViewModelTests {

    class InitialState {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel by lazy {
            SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), NavigatorMock())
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
            SignedInViewModel(User("ada@example.com"), repository, UserRepositoryMock(), NavigatorMock())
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
            SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), navigator)
        }

        @Test
        fun givenChangePassword_thenPushesTheChangePasswordRoute() {
            viewModel.changePassword()

            assertEquals(listOf(AppRoute.ChangePassword), navigator.pushes)
        }

        @Test
        fun givenDevices_thenPushesTheDevicesRoute() {
            viewModel.devices()

            assertEquals(listOf(AppRoute.Devices), navigator.pushes)
        }

        @Test
        fun givenChangeEmail_thenPushesTheChangeEmailRoute() {
            viewModel.changeEmail()

            assertEquals(listOf(AppRoute.ChangeEmail), navigator.pushes)
        }
    }

    class EditProfileNavigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenEditProfile_thenPushesTheProfileRoute() {
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), navigator)

            viewModel.editProfile()

            assertEquals(listOf(AppRoute.Profile), navigator.pushes)
        }

        @Test
        fun givenAShownStatus_whenOpeningTheProfile_thenTheStatusGoesAway() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, navigator)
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
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), NavigatorMock())

            assertTrue(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.profile)
            assertEquals("ada@example.com", viewModel.state.value.email)
        }

        @Test
        fun givenAProfile_whenTheScreenIsShown_thenTheCardShowsItAndIsNotLoading() = runTest {
            val saved = Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg")
            val users = UserRepositoryMock(profile = saved)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            viewModel.onShown()

            assertEquals(saved, viewModel.state.value.profile)
            assertFalse(viewModel.state.value.isLoading)
        }

        @Test
        fun givenTheScreenIsShown_whenTheProfileIsRead_thenAsksTheRepositoryToRefreshUnlessLive() = runTest {
            val users = UserRepositoryMock()
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            viewModel.onShown()

            assertEquals(listOf<UserRepositoryMock.Call>(UserRepositoryMock.Call.RefreshProfileUnlessLive), users.calls)
        }

        @Test
        fun givenTheStreamIsLive_whenTheScreenIsShownAgain_thenNothingIsFetched() = runTest {
            val users = UserRepositoryMock(profile = Profile("ada@example.com", "ada", null, null))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())
            viewModel.onShown()
            users.isLive = true
            users.profile = Profile("ada@example.com", "other", null, null)

            viewModel.onShown()

            assertEquals("ada", viewModel.state.value.profile?.username)
        }

        @Test
        fun givenTheProfileChangedOnAnotherDevice_whenTheStoreChanges_thenTheCardShowsItWithNoAction() = runTest {
            val users = UserRepositoryMock()
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            users.profileStore.value = Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg")

            assertEquals("Ada Lovelace", viewModel.state.value.profile?.fullName)
            assertEquals("https://media.example.com/a.jpg", viewModel.state.value.profile?.avatarUrl)
            assertFalse(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.status)
        }

        @Test
        fun givenTheReadFails_whenTheScreenIsShown_thenTheCardKeepsWhatItHad() = runTest {
            val users = UserRepositoryMock(profileError = AuthError.Transport)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            viewModel.onShown()

            assertTrue(viewModel.state.value.isLoading)
        }
    }

    class DeleteUserNavigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenDeleteUser_thenPushesTheDeleteUserRoute() {
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), UserRepositoryMock(), navigator)

            viewModel.deleteUser()

            assertEquals(listOf(AppRoute.DeleteUser), navigator.pushes)
        }

        @Test
        fun givenAShownStatus_whenOpeningDeleteUser_thenTheStatusGoesAway() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, navigator)
            viewModel.onShown()

            viewModel.deleteUser()

            assertNull(viewModel.state.value.status)
        }
    }

    class Status {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAPasswordChange_whenTheScreenIsShown_thenShowsPasswordChanged() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            viewModel.onShown()

            assertEquals(ChangeStatus.PasswordChanged, viewModel.state.value.status)
        }

        @Test
        fun givenAnEmailChange_whenTheScreenIsShown_thenShowsEmailChanged() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.EmailChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            viewModel.onShown()

            assertEquals(ChangeStatus.EmailChanged, viewModel.state.value.status)
        }

        @Test
        fun givenTheStatusWasConsumed_whenTheScreenIsShownAgain_thenTheStatusStaysAndIsNotConsumedTwice() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())
            viewModel.onShown()

            viewModel.onShown()

            assertEquals(ChangeStatus.PasswordChanged, viewModel.state.value.status)
            assertNull(users.consumeChangeStatus())
        }

        @Test
        fun givenAShownStatus_whenOpeningAChangeScreen_thenTheStatusGoesAway() = runTest {
            val users = UserRepositoryMock(changeStatus = ChangeStatus.PasswordChanged)
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())
            viewModel.onShown()

            viewModel.changeEmail()

            assertNull(viewModel.state.value.status)
        }
    }

    class EmailFollowsTheSession {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAConfirmedEmailChange_whenTheSessionStateChanges_thenShowsTheNewEmail() = runTest {
            val users = UserRepositoryMock(SessionState.SignedIn(User("ada@example.com")))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            users.states.value = SessionState.SignedIn(User("new@example.com"))

            assertEquals("new@example.com", viewModel.state.value.email)
        }

        @Test
        fun givenALoadedProfile_whenTheEmailChanges_thenKeepsTheProfileFieldsWithTheNewEmail() = runTest {
            val users = UserRepositoryMock(SessionState.SignedIn(User("ada@example.com")), profile = Profile("ada@example.com", "ada", "Ada", null))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())
            viewModel.onShown()

            users.states.value = SessionState.SignedIn(User("new@example.com"))

            assertEquals(Profile("new@example.com", "ada", "Ada", null), viewModel.state.value.profile)
        }

        @Test
        fun givenSignedOutState_whenItIsEmitted_thenKeepsTheLastEmail() = runTest {
            val users = UserRepositoryMock(SessionState.SignedIn(User("ada@example.com")))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            users.states.value = SessionState.SignedOut

            assertEquals("ada@example.com", viewModel.state.value.email)
        }
    }
}
