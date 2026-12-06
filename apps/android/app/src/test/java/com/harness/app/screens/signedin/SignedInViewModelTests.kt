package com.harness.app.screens.signedin

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.ChangeStatus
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
        fun givenSignedOutState_whenItIsEmitted_thenKeepsTheLastEmail() = runTest {
            val users = UserRepositoryMock(SessionState.SignedIn(User("ada@example.com")))
            val viewModel = SignedInViewModel(User("ada@example.com"), AuthRepositoryMock(), users, NavigatorMock())

            users.states.value = SessionState.SignedOut

            assertEquals("ada@example.com", viewModel.state.value.email)
        }
    }
}
