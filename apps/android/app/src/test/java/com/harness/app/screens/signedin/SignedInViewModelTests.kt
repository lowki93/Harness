package com.harness.app.screens.signedin

import com.harness.app.core.model.User
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class SignedInViewModelTests {
    @get:Rule
    val mainDispatcher = MainDispatcherRule()
    private val repository = AuthRepositoryMock()
    private val viewModel = SignedInViewModel(User("ada@example.com"), repository)

    @Test
    fun givenSignedInUser_whenCreated_thenShowsItsEmailAndIsNotLoggingOut() {
        assertEquals("ada@example.com", viewModel.state.value.email)
        assertFalse(viewModel.state.value.isLoggingOut)
    }

    @Test
    fun whenLoggingOut_thenOnlyCallsTheRepository() = runTest {
        viewModel.logOut()

        assertEquals(listOf<Call>(Call.LogOut), repository.calls)
    }

    @Test
    fun givenLogOutInFlight_thenIsLoggingOutAndASecondTapDoesNothing() = runTest {
        repository.gate = CompletableDeferred()

        viewModel.logOut()
        viewModel.logOut()

        assertTrue(viewModel.state.value.isLoggingOut)
        assertEquals(1, repository.calls.size)
        repository.gate!!.complete(Unit)
    }
}
