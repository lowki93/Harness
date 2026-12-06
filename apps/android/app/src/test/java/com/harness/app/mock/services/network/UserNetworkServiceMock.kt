package com.harness.app.mock.services.network

import com.harness.app.core.model.Device
import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.Username
import com.harness.app.core.model.Password
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.user.UserNetworkService
import kotlinx.coroutines.CompletableDeferred

/**
 * Replays a fixed result and counts calls; [gate] holds the call in flight until completed.
 * [result] answers `me`; [actionResult] answers the change password, request and resend actions;
 * [profileResult] answers `profile`, [updateProfileResult] `updateProfile`;
 * [confirmResult] answers a confirm; [devicesResult] answers the device list, [actionResult] the device log outs. Every call is recorded in [calls].
 */
internal class UserNetworkServiceMock(
    private val result: Result<User> = Result.success(User("ada@example.com")),
    private val actionResult: Result<Unit> = Result.success(Unit),
    private val confirmResult: Result<User> = Result.success(User("new@example.com")),
    private val devicesResult: Result<List<Device>> = Result.success(emptyList()),
    private val profileResult: Result<Profile> = Result.success(Profile("ada@example.com")),
    private val updateProfileResult: Result<Profile> = Result.success(Profile("ada@example.com")),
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
        data object Profile : Call
        data class UpdateProfile(val username: String?, val fullName: String?) : Call
        data object Devices : Call
        data class LogOutDevice(val id: String) : Call
        data object LogOutOtherDevices : Call
    }

    override suspend fun me(): User {
        callCount++
        gate?.await()
        return result.getOrThrow()
    }

    override suspend fun profile(): Profile {
        recordedCalls += Call.Profile
        gate?.await()
        return profileResult.getOrThrow()
    }

    override suspend fun updateProfile(username: Username?, fullName: FullName?): Profile {
        recordedCalls += Call.UpdateProfile(username?.value, fullName?.value)
        gate?.await()
        return updateProfileResult.getOrThrow()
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

    override suspend fun devices(): List<Device> {
        recordedCalls += Call.Devices
        gate?.await()
        return devicesResult.getOrThrow()
    }

    override suspend fun logOutDevice(id: String) {
        recordedCalls += Call.LogOutDevice(id)
        gate?.await()
        actionResult.getOrThrow()
    }

    override suspend fun logOutOtherDevices() {
        recordedCalls += Call.LogOutOtherDevices
        gate?.await()
        actionResult.getOrThrow()
    }
}
