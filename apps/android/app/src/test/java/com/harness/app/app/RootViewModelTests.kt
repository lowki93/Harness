package com.harness.app.app

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.User
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.UserRepositoryMock
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test

private val signedIn = SessionState.SignedIn(User("ada@example.com"))

class RootViewModelTests {
    @get:Rule
    val mainDispatcher = MainDispatcherRule()

    @Test
    fun givenStateNotLoaded_whenCreated_thenHasNoState() = runTest {
        val viewModel = RootViewModel(UserRepositoryMock(initial = null))

        assertNull(viewModel.state.value)
    }

    @Test
    fun givenSignedOut_whenCreated_thenStateIsSignedOutAndNothingIsRefreshed() = runTest {
        val repository = UserRepositoryMock(SessionState.SignedOut)

        val viewModel = RootViewModel(repository)

        assertEquals(SessionState.SignedOut, viewModel.state.value)
        assertEquals(0, repository.refreshCount)
    }

    @Test
    fun givenSignedOutThenLoggedIn_thenStateFollowsAndNothingIsRefreshed() = runTest {
        val repository = UserRepositoryMock(SessionState.SignedOut)
        val viewModel = RootViewModel(repository)

        repository.states.value = signedIn

        assertEquals(signedIn, viewModel.state.value)
        assertEquals(0, repository.refreshCount)
    }

    @Test
    fun givenRestoredSession_whenCreated_thenRefreshesItOnce() = runTest {
        val repository = UserRepositoryMock(signedIn)

        val viewModel = RootViewModel(repository)

        assertEquals(signedIn, viewModel.state.value)
        assertEquals(1, repository.refreshCount)
    }

    @Test
    fun givenStateLoadedLater_whenItIsSignedIn_thenRefreshesItOnce() = runTest {
        val repository = UserRepositoryMock(initial = null)
        RootViewModel(repository)

        repository.states.value = signedIn

        assertEquals(1, repository.refreshCount)
    }

    @Test
    fun givenRestoredSessionLoggedOutAndInAgain_thenRefreshesOnlyAtLaunch() = runTest {
        val repository = UserRepositoryMock(signedIn)
        val viewModel = RootViewModel(repository)

        repository.states.value = SessionState.SignedOut
        repository.states.value = SessionState.SignedIn(User("bob@example.com"))

        assertEquals(SessionState.SignedIn(User("bob@example.com")), viewModel.state.value)
        assertEquals(1, repository.refreshCount)
    }

    @Test
    fun givenRefreshFails_whenCreated_thenKeepsFollowingTheState() = runTest {
        for (error in listOf(AuthError.Transport, AuthError.Unexpected, AuthError.SessionExpired)) {
            val repository = UserRepositoryMock(signedIn, refreshResult = Result.failure(error))
            val viewModel = RootViewModel(repository)

            repository.states.value = SessionState.SignedOut

            assertEquals("$error", SessionState.SignedOut, viewModel.state.value)
        }
    }
}
