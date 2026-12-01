package com.harness.app.mock.services.network

import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.Session
import com.harness.app.core.services.network.auth.AuthNetworkService
import kotlinx.coroutines.CompletableDeferred

/**
 * Replays fixed results and records each call. When [gate] is set, calls wait for it,
 * so a test can act while a request is in flight.
 */
internal class AuthNetworkServiceMock(
    private val sessionResult: Result<Session> = Result.success(Session("tok_abc123", "ada@example.com")),
    private val logOutResult: Result<Unit> = Result.success(Unit),
) : AuthNetworkService {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data class SignUp(val email: String, val password: String) : Call
        data class LogIn(val email: String, val password: String) : Call
        data object LogOut : Call
    }

    override suspend fun signUp(email: Email, password: Password): Session {
        recordedCalls += Call.SignUp(email.value, password.value)
        gate?.await()
        return sessionResult.getOrThrow()
    }

    override suspend fun logIn(email: Email, password: String): Session {
        recordedCalls += Call.LogIn(email.value, password)
        gate?.await()
        return sessionResult.getOrThrow()
    }

    override suspend fun logOut() {
        recordedCalls += Call.LogOut
        gate?.await()
        logOutResult.getOrThrow()
    }
}
