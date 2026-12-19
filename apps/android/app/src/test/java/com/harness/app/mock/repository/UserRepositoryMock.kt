package com.harness.app.mock.repository

import com.harness.app.app.main.AppLink
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.Device
import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.Username
import com.harness.app.core.model.Password
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.repository.LinkInbox
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * A session state the test drives through [states], a fixed refresh result, a one-shot sign-out reason and change status.
 * Every change action is recorded in [calls] and fails with [actionError] when set; [gate] keeps one in flight.
 * [profile] answers the profile read and [updateProfile] the save, both failing with [actionError] when set; a save returns what was sent.
 * An avatar upload gives the profile a new avatar URL and a removal clears it; both fail with [actionError] when set and are recorded in [calls].
 * [twoFactor] answers the two-factor status, failing with [actionError] when set; [devices] answers the device list; the device log outs are recorded in [calls] and fail with [actionError].
 * A request sets the pending change and a confirm clears it, like the real repository.
 */
internal class UserRepositoryMock(
    initial: SessionState? = SessionState.SignedOut,
    private val refreshResult: Result<User> = Result.success(User("ada@example.com")),
    private var signOutReason: SignOutReason? = null,
    private var changeStatus: ChangeStatus? = null,
    override var pendingEmailChange: String? = null,
    var actionError: AuthError? = null,
    var devices: List<Device> = emptyList(),
    var twoFactor: TwoFactorStatus = TwoFactorStatus(passkeyCount = 0),
    var profile: Profile = Profile("ada@example.com"),
    var profileError: AuthError? = null,
) : UserRepository {
    val states = MutableStateFlow(initial)
    var refreshCount = 0
        private set
    private var isLaunchClaimed = false
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    /** The profile store screens observe; the profile read, save and avatar calls write to it like the real repository. */
    val profileStore = MutableStateFlow<Profile?>(null)

    /** Whether the stream counts as live: [refreshProfileUnlessLive] fetches only when it is not. */
    var isLive = false

    /** What [followProfileEvents] runs: by default it stays connected until cancelled; a test scripts a stream or a failure. */
    var followHandler: suspend (onNotificationsChanged: () -> Unit) -> Unit = { awaitCancellation() }
    var followCount = 0
        private set

    /** Drive the screens: a test opens a link, or keeps one for a code screen, on the real inbox. */
    override val links = LinkInbox<AppLink>()

    sealed interface Call {
        data class ChangePassword(val currentPassword: String, val newPassword: String) : Call
        data class RequestEmailChange(val newEmail: String, val currentPassword: String) : Call
        data class ConfirmEmailChange(val code: String) : Call
        data object ResendEmailChange : Call
        data object CancelEmailChange : Call
        data class DeleteUser(val currentPassword: String) : Call
        data object ReadProfile : Call
        data object RefreshProfileUnlessLive : Call
        data class UpdateProfile(val username: String?, val fullName: String?) : Call
        class UploadAvatar(val bytes: ByteArray) : Call
        data object RemoveAvatar : Call
        data object Devices : Call
        data object TwoFactorStatus : Call
        data class LogOutDevice(val id: String) : Call
        data object LogOutOtherDevices : Call
    }

    override suspend fun sessionStates(): StateFlow<SessionState?> = states

    override suspend fun refreshCurrentUser(): User {
        refreshCount++
        return refreshResult.getOrThrow()
    }

    override suspend fun profile(): Profile {
        recordedCalls += Call.ReadProfile
        gate?.await()
        profileError?.let { throw it }
        profileStore.value = profile
        return profile
    }

    override fun profileStates(): StateFlow<Profile?> = profileStore

    override suspend fun followProfileEvents(onNotificationsChanged: () -> Unit) {
        followCount++
        followHandler(onNotificationsChanged)
    }

    override suspend fun refreshProfileUnlessLive() {
        recordedCalls += Call.RefreshProfileUnlessLive
        if (isLive) return
        gate?.await()
        profileError?.let { throw it }
        profileStore.value = profile
    }

    override suspend fun updateProfile(username: Username?, fullName: FullName?): Profile {
        recordedCalls += Call.UpdateProfile(username?.value, fullName?.value)
        gate?.await()
        actionError?.let { throw it }
        return profile.copy(username = username?.value, fullName = fullName?.value).also {
            profile = it
            profileStore.value = it
        }
    }

    override suspend fun uploadAvatar(jpeg: ByteArray): Profile {
        recordedCalls += Call.UploadAvatar(jpeg)
        gate?.await()
        actionError?.let { throw it }
        return profile.copy(avatarUrl = "https://media.example.com/avatars/usr_1/new.jpg").also {
            profile = it
            profileStore.value = it
        }
    }

    override suspend fun removeAvatar() {
        recordedCalls += Call.RemoveAvatar
        gate?.await()
        actionError?.let { throw it }
        profile = profile.copy(avatarUrl = null)
        profileStore.value = profileStore.value?.copy(avatarUrl = null)
    }

    override suspend fun endRejectedSession(generation: Int, error: AuthError): Boolean = false

    override suspend fun consumeSignOutReason(): SignOutReason? = signOutReason.also { signOutReason = null }

    /** The real rule: `true` once, like one process. */
    override suspend fun claimLaunchCheck(): Boolean = !isLaunchClaimed.also { isLaunchClaimed = true }

    override suspend fun changePassword(currentPassword: String, newPassword: Password) {
        recordedCalls += Call.ChangePassword(currentPassword, newPassword.value)
        gate?.await()
        actionError?.let { throw it }
    }

    override suspend fun requestEmailChange(newEmail: Email, currentPassword: String) {
        recordedCalls += Call.RequestEmailChange(newEmail.value, currentPassword)
        gate?.await()
        actionError?.let { throw it }
        pendingEmailChange = newEmail.value
    }

    override suspend fun confirmEmailChange(code: VerificationCode) {
        recordedCalls += Call.ConfirmEmailChange(code.value)
        gate?.await()
        actionError?.let { throw it }
    }

    override suspend fun resendEmailChange() {
        recordedCalls += Call.ResendEmailChange
        gate?.await()
        actionError?.let { throw it }
    }

    override fun cancelEmailChange() {
        recordedCalls += Call.CancelEmailChange
        pendingEmailChange = null
    }

    override suspend fun deleteUser(currentPassword: String) {
        recordedCalls += Call.DeleteUser(currentPassword)
        gate?.await()
        actionError?.let { throw it }
    }

    override suspend fun consumeChangeStatus(): ChangeStatus? = changeStatus.also { changeStatus = null }

    override suspend fun devices(): List<Device> {
        recordedCalls += Call.Devices
        gate?.await()
        actionError?.let { throw it }
        return devices
    }

    override suspend fun twoFactorStatus(): TwoFactorStatus {
        recordedCalls += Call.TwoFactorStatus
        gate?.await()
        actionError?.let { throw it }
        return twoFactor
    }

    override suspend fun logOutDevice(id: String) {
        recordedCalls += Call.LogOutDevice(id)
        gate?.await()
        actionError?.let { throw it }
    }

    override suspend fun logOutOtherDevices() {
        recordedCalls += Call.LogOutOtherDevices
        gate?.await()
        actionError?.let { throw it }
    }
}
