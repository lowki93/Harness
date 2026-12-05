package com.harness.app.screens.deleteuser

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.UserRepositoryMock
import com.harness.app.mock.repository.UserRepositoryMock.Call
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
class DeleteUserViewModelTests {

    class Validation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel = DeleteUserViewModel(UserRepositoryMock(), NavigatorMock())

        @Test
        fun givenAnEmptyPassword_thenCannotSubmit() {
            assertFalse(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenATypedPassword_thenCanSubmit() {
            viewModel.onCurrentPasswordChange("old-secret1")

            assertTrue(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenAnEmptiedPassword_thenCannotSubmitAgain() {
            viewModel.onCurrentPasswordChange("old-secret1")
            viewModel.onCurrentPasswordChange("")

            assertFalse(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenAnEmptyPassword_whenSubmitting_thenSendsNothing() {
            val repository = UserRepositoryMock()
            val viewModel = DeleteUserViewModel(repository, NavigatorMock())

            viewModel.submit()

            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenAPassword_whenPrinted_thenHidesIt() {
            viewModel.onCurrentPasswordChange("old-secret1")

            assertFalse(viewModel.state.value.toString().contains("old-secret1"))
        }
    }

    class Submit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenAPassword_whenSubmitting_thenCallsTheRepositoryAndDoesNotNavigate() = runTest {
            val repository = UserRepositoryMock()
            val viewModel = DeleteUserViewModel(repository, navigator)
            viewModel.onCurrentPasswordChange("old-secret1")

            viewModel.submit()

            assertEquals(listOf<Call>(Call.DeleteUser("old-secret1")), repository.calls)
            assertEquals(0, navigator.popCount)
            assertTrue(navigator.pushes.isEmpty())
            assertFalse(viewModel.state.value.isSubmitting)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenIncorrectPassword_whenSubmitting_thenSetsTheFieldErrorAndStays() = runTest {
            val viewModel = DeleteUserViewModel(UserRepositoryMock(actionError = AuthError.IncorrectPassword), navigator)
            viewModel.onCurrentPasswordChange("wrong")

            viewModel.submit()

            assertTrue(viewModel.state.value.isCurrentPasswordIncorrect)
            assertNull(viewModel.state.value.error)
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenIncorrectPassword_whenEditingThePassword_thenTheFieldErrorGoesAway() = runTest {
            val viewModel = DeleteUserViewModel(UserRepositoryMock(actionError = AuthError.IncorrectPassword), navigator)
            viewModel.onCurrentPasswordChange("wrong")
            viewModel.submit()

            viewModel.onCurrentPasswordChange("other")

            assertFalse(viewModel.state.value.isCurrentPasswordIncorrect)
        }

        @Test
        fun givenTooManyAttemptsOrTransport_whenSubmitting_thenSetsTheBannerAndKeepsThePassword() = runTest {
            for (failure in listOf(AuthError.TooManyAttempts, AuthError.Transport, AuthError.Unexpected)) {
                val viewModel = DeleteUserViewModel(UserRepositoryMock(actionError = failure), navigator)
                viewModel.onCurrentPasswordChange("old-secret1")

                viewModel.submit()

                assertEquals("$failure", failure, viewModel.state.value.error)
                assertEquals("old-secret1", viewModel.state.value.currentPassword)
                assertFalse(viewModel.state.value.isSubmitting)
            }
        }

        @Test
        fun givenTheSessionEnded_whenSubmitting_thenShowsNoBannerBecauseTheRootSwaps() = runTest {
            for (failure in listOf(AuthError.SessionExpired, AuthError.SignedOut)) {
                val viewModel = DeleteUserViewModel(UserRepositoryMock(actionError = failure), navigator)
                viewModel.onCurrentPasswordChange("old-secret1")

                viewModel.submit()

                assertNull("$failure", viewModel.state.value.error)
                assertFalse("$failure", viewModel.state.value.isCurrentPasswordIncorrect)
            }
        }

        @Test
        fun givenABannerShown_whenSubmittingAgain_thenTheBannerClears() = runTest {
            val repository = UserRepositoryMock(actionError = AuthError.Transport)
            val viewModel = DeleteUserViewModel(repository, navigator)
            viewModel.onCurrentPasswordChange("old-secret1")
            viewModel.submit()
            repository.actionError = null
            repository.gate = CompletableDeferred()

            viewModel.submit()

            assertNull(viewModel.state.value.error)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenTheCallInFlight_thenIsSubmittingAndASecondSubmitDoesNothing() = runTest {
            val repository = UserRepositoryMock().apply { gate = CompletableDeferred() }
            val viewModel = DeleteUserViewModel(repository, navigator)
            viewModel.onCurrentPasswordChange("old-secret1")

            viewModel.submit()
            viewModel.submit()

            assertTrue(viewModel.state.value.isSubmitting)
            assertFalse(viewModel.state.value.canSubmit)
            assertEquals(1, repository.calls.size)
            repository.gate!!.complete(Unit)
        }
    }

    class Cancel {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenTheScreen_whenCancelling_thenPopsWithoutCallingTheRepository() {
            val repository = UserRepositoryMock()
            val navigator = NavigatorMock<AppRoute>()

            DeleteUserViewModel(repository, navigator).cancel()

            assertEquals(1, navigator.popCount)
            assertTrue(repository.calls.isEmpty())
        }
    }
}
