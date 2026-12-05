package com.harness.app.mock.services.network

import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.user.UserNetworkService
import kotlinx.coroutines.CompletableDeferred

/**
 * Replays a fixed result and counts calls; [gate] holds the call in flight until completed.
 * [result] answers `me`; [actionResult] answers the change password, request and resend actions;
 * [confirmResult] answers a confirm. Every call is recorded in [calls].
 */
internal class UserNetworkServiceMock(
    private val result: Result<User> = Result.success(User("ada@example.com")),
    private val actionResult: Result<Unit> = Result.success(Unit),
    private val confirmResult: Result<User> = Result.success(User("new@example.com")),
) : UserNetworkService {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var callCount = 0
        private set
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data class ChangePassword(val currentPassword: String, val newPassword: String) : Call
        data class RequestEmailChange(val newEmail: String, val currentPassword: String) : Call
        data class ConfirmEmailChange(val code: String) : Call
        data object ResendEmailChange : Call
        data class DeleteUser(val currentPassword: String) : Call
    }

    override suspend fun me(): User {
        callCount++
        gate?.await()
        return result.getOrThrow()
    }

    override suspend fun changePassword(currentPassword: String, newPassword: Password) {
        recordedCalls += Call.ChangePassword(currentPassword, newPassword.value)
        gate?.await()
        actionResult.getOrThrow()
    }

    override suspend fun requestEmailChange(newEmail: Email, currentPassword: String) {
        recordedCalls += Call.RequestEmailChange(newEmail.value, currentPassword)
        gate?.await()
        actionResult.getOrThrow()
    }

    override suspend fun confirmEmailChange(code: VerificationCode): User {
        recordedCalls += Call.ConfirmEmailChange(code.value)
        gate?.await()
        return confirmResult.getOrThrow()
    }

    override suspend fun resendEmailChange() {
        recordedCalls += Call.ResendEmailChange
        gate?.await()
        actionResult.getOrThrow()
    }

    override suspend fun deleteUser(currentPassword: String) {
        recordedCalls += Call.DeleteUser(currentPassword)
        gate?.await()
        actionResult.getOrThrow()
    }
}
