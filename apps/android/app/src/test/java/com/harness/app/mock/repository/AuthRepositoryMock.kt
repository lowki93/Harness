package com.harness.app.mock.repository

import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.CompletableDeferred

/** Records each action and replays [result]; [gate] keeps an action in flight until completed. */
internal class AuthRepositoryMock(private val result: Result<Unit> = Result.success(Unit)) : AuthRepository {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data class SignUp(val email: String, val password: String) : Call
        data class LogIn(val email: String, val password: String) : Call
        data object LogOut : Call
    }

    override suspend fun signUp(email: Email, password: Password) {
        recordedCalls += Call.SignUp(email.value, password.value)
        gate?.await()
        result.getOrThrow()
    }

    override suspend fun logIn(email: Email, password: String) {
        recordedCalls += Call.LogIn(email.value, password)
        gate?.await()
        result.getOrThrow()
    }

    override suspend fun logOut() {
        recordedCalls += Call.LogOut
        gate?.await()
    }
}
