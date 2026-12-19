package com.harness.app.core.repository

import com.harness.app.app.main.AppLink
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.Device
import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.ProfileStreamEvent
import com.harness.app.core.model.Username
import com.harness.app.core.model.Password
import com.harness.app.core.model.Session
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.avatar.AvatarUploadService
import com.harness.app.core.services.network.user.UserNetworkService
import com.harness.app.core.services.storage.SessionStorage
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** The signed-in user, checked against the API, and the session state that carries it (D57, D59). */
internal interface UserRepository {
    /** The session state: `null` until loaded, then signed in on save and signed out on clear (D59). */
    suspend fun sessionStates(): StateFlow<SessionState?>

    /**
     * Checks the stored session against `GET /v1/users/me` and returns the user. Throws [AuthError] only.
     * An expired or rejected session is cleared; a transport error keeps it.
     */
    suspend fun refreshCurrentUser(): User

    /**
     * The profile for the Signed-in card and the Profile form. Throws [AuthError] only; a rejected session ends the
     * session like a refresh does, any other failure keeps it. Same for [updateProfile].
     */
    suspend fun profile(): Profile

    /**
     * The profile every screen observes (D22): `null` until a read, a save or a stream event writes it, and again after
     * the session ends. Every [profile], [updateProfile], [uploadAvatar], [removeAvatar] and stream event writes to it.
     */
    fun profileStates(): StateFlow<Profile?>

    /**
     * Follows the live profile stream (D23): writes each event to the store, and returns when the server ends the
     * stream or the caller is cancelled; each notifications signal calls [onNotificationsChanged]. Throws [AuthError]
     * only; a rejected session ends the session like any call.
     */
    suspend fun followProfileEvents(onNotificationsChanged: () -> Unit)

    /** Reads the profile into the store unless the stream is live, where the next event does it (AC7, AC9). Throws [AuthError] only. */
    suspend fun refreshProfileUnlessLive()

    /** Saves both fields at once, a `null` clearing it. Throws [AuthError.UsernameTaken] for a taken or reserved username. */
    suspend fun updateProfile(username: Username?, fullName: FullName?): Profile

    /**
     * Uploads [jpeg] as the new avatar: presign, PUT to storage, then confirm (D18). The profile it returns is the
     * only point where the avatar changes, so a failure at any step leaves the old one. Throws [AuthError] only:
     * [AuthError.UnsupportedPhoto] over 5 MB, [AuthError.TooManyAttempts] past 10 an hour.
     */
    suspend fun uploadAvatar(jpeg: ByteArray): Profile

    /** Clears the avatar; the profile then shows initials. Throws [AuthError] only. */
    suspend fun removeAvatar()

    /**
     * The one place a rejected session ends, for every repository: [AuthError.SessionExpired] records
     * [SignOutReason.SessionExpired] and [AuthError.SignedOut] records nothing, then the session is cleared only if it
     * is still [generation]. Any other [error] does nothing. Returns whether the session was cleared.
     */
    suspend fun endRejectedSession(generation: Int, error: AuthError): Boolean

    /** Why the last refresh ended the session, once: the next call returns `null` (D58). */
    suspend fun consumeSignOutReason(): SignOutReason?

    /**
     * `true` for the first caller in this process only: the first session state it sees was restored at launch
     * (D60). A later activity in the same process gets `false`, so it never checks the session again.
     */
    suspend fun claimLaunchCheck(): Boolean

    /**
     * The new email a code was sent to, which the Confirm email screen completes: in memory only, so a new process
     * has none (D18). One at a time: a new request replaces it.
     */
    val pendingEmailChange: String?

    /** The code links of this flow, kept until a screen reads them: a root screen reads each arrival, a code screen reads its code (D30, D31). */
    val links: LinkInbox<AppLink>

    /** Throws [AuthError] only. Other sessions are revoked by the API; this one stays signed in. */
    suspend fun changePassword(currentPassword: String, newPassword: Password)

    /** Sends a code to [newEmail] and keeps it pending. */
    suspend fun requestEmailChange(newEmail: Email, currentPassword: String)

    /** Updates the stored email, keeping the token and the session identity, so the session state shows it everywhere (D14, D27). */
    suspend fun confirmEmailChange(code: VerificationCode)

    /** Sends a new code to the pending email; the pending change is kept. */
    suspend fun resendEmailChange()

    /** Drops the pending change on this device only (D18). */
    fun cancelEmailChange()

    /**
     * Erases the user, then clears the local session recording [SignOutReason.UserDeleted], so Log in explains it.
     * The clear survives the caller leaving the screen. Throws [AuthError] only; a failure keeps the session.
     */
    suspend fun deleteUser(currentPassword: String)

    /**
     * The signed-in devices, this one first. Throws [AuthError] only; a rejected session ends the session like a
     * refresh does, any other failure keeps it. Same for [logOutDevice] and [logOutOtherDevices].
     */
    suspend fun devices(): List<Device>

    /**
     * Whether two-factor is on and with how many passkeys (D18). Throws [AuthError] only; a rejected session ends the session
     * like a refresh does, any other failure keeps it.
     */
    suspend fun twoFactorStatus(): TwoFactorStatus

    suspend fun logOutDevice(id: String)

    suspend fun logOutOtherDevices()

    /** What the last change achieved, once: the next call returns `null` (D27). */
    suspend fun consumeChangeStatus(): ChangeStatus?
}

internal class DefaultUserRepository(
    private val networkService: UserNetworkService,
    private val storage: SessionStorage,
    private val avatarUploader: AvatarUploadService,
) : UserRepository {

    /** Guards [signOutReason], so Log in reads it only once a refresh that ends the session has settled. */
    private val mutex = Mutex()

    /** Kept in memory only: it is not a stored fact, just a message for the next Log in screen. */
    private var signOutReason: SignOutReason? = null

    @Volatile
    override var pendingEmailChange: String? = null
        private set

    override val links = LinkInbox<AppLink>()

    /** Guarded by [mutex], like [signOutReason]. */
    private var changeStatus: ChangeStatus? = null

    /** One repository per process (`AppDependencies`), so this outlives every activity. */
    private val isLaunchClaimed = AtomicBoolean(false)

    override suspend fun sessionStates(): StateFlow<SessionState?> = storage.states()

    override suspend fun refreshCurrentUser(): User {
        // Read before the first load, so a log out and log in during the call make this refresh stale (D16).
        val startedAt = storage.generation()
        val stored = try {
            storage.load()
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            // Like a transport error: the session stays and the user stays signed in.
            throw AuthError.Transport
        }
        if (stored == null) throw AuthError.SignedOut
        try {
            return networkService.me()
        } catch (error: AuthError) {
            // A silent sign-out records nothing.
            endRejectedSession(startedAt, error)
            throw error
        }
    }

    /** Live from the stream's first event until it ends or fails; read by [refreshProfileUnlessLive]. */
    private val isLive = AtomicBoolean(false)

    override fun profileStates(): StateFlow<Profile?> = storage.profileStates()

    override suspend fun profile(): Profile =
        guarded { generation -> networkService.profile().also { storage.saveProfile(it, generation) } }

    override suspend fun followProfileEvents(onNotificationsChanged: () -> Unit) {
        try {
            guarded { generation ->
                networkService.profileEvents().collect { event ->
                    isLive.set(true)
                    when (event) {
                        is ProfileStreamEvent.Profile -> storage.saveProfile(event.profile, generation)
                        ProfileStreamEvent.NotificationsChanged -> onNotificationsChanged()
                    }
                }
            }
        } finally {
            isLive.set(false)
        }
    }

    override suspend fun refreshProfileUnlessLive() {
        if (!isLive.get()) profile()
    }

    override suspend fun updateProfile(username: Username?, fullName: FullName?): Profile =
        guarded { generation -> networkService.updateProfile(username, fullName).also { storage.saveProfile(it, generation) } }

    override suspend fun uploadAvatar(jpeg: ByteArray): Profile {
        if (jpeg.isEmpty() || jpeg.size > AVATAR_MAX_BYTES) throw AuthError.UnsupportedPhoto
        return guarded { generation ->
            val ticket = networkService.requestAvatarUpload(AVATAR_CONTENT_TYPE, jpeg.size)
            avatarUploader.put(ticket.uploadUrl, AVATAR_CONTENT_TYPE, jpeg)
            networkService.confirmAvatar(ticket.key).also { storage.saveProfile(it, generation) }
        }
    }

    /** The store drops the avatar at once, without waiting for the stream's event (it is the same answer). */
    override suspend fun removeAvatar() = guarded { generation ->
        networkService.removeAvatar()
        val stored = storage.profileStates().value
        if (stored != null) storage.saveProfile(stored.copy(avatarUrl = null), generation)
    }

    override suspend fun claimLaunchCheck(): Boolean = !isLaunchClaimed.getAndSet(true)

    override suspend fun changePassword(currentPassword: String, newPassword: Password) {
        guarded { networkService.changePassword(currentPassword, newPassword) }
        recordStatus(ChangeStatus.PasswordChanged)
    }

    override suspend fun requestEmailChange(newEmail: Email, currentPassword: String) {
        guarded { networkService.requestEmailChange(newEmail, currentPassword) }
        pendingEmailChange = newEmail.value
        links.consumeKept()
    }

    override suspend fun confirmEmailChange(code: VerificationCode) {
        val startedAt = storage.generation()
        val user = guarded(startedAt) { networkService.confirmEmailChange(code) }
        // Dropped when the session changed meanwhile (D16): a stale answer never touches another session.
        // The generation is untouched, so a profile stream opened before keeps writing (D30).
        val saved = try {
            storage.updateEmail(user.email, ifGenerationIs = startedAt)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            throw AuthError.Unexpected
        }
        if (!saved) return
        pendingEmailChange = null
        recordStatus(ChangeStatus.EmailChanged)
    }

    override suspend fun resendEmailChange() = guarded { networkService.resendEmailChange() }

    override suspend fun deleteUser(currentPassword: String) {
        val startedAt = storage.generation()
        guarded(startedAt) { networkService.deleteUser(currentPassword) }
        pendingEmailChange = null
        // The user is gone on the server: leaving the screen must not leave a dead session behind.
        withContext(NonCancellable) { endSession(startedAt, SignOutReason.UserDeleted) }
    }

    override suspend fun devices(): List<Device> = guarded { networkService.devices() }

    override suspend fun twoFactorStatus(): TwoFactorStatus = guarded { networkService.twoFactorStatus() }

    override suspend fun logOutDevice(id: String) = guarded { networkService.logOutDevice(id) }

    override suspend fun logOutOtherDevices() = guarded { networkService.logOutOtherDevices() }

    override fun cancelEmailChange() {
        links.consumeKept()
        pendingEmailChange = null
    }

    override suspend fun consumeChangeStatus(): ChangeStatus? = mutex.withLock {
        changeStatus.also { changeStatus = null }
    }

    override suspend fun consumeSignOutReason(): SignOutReason? = mutex.withLock {
        signOutReason.also { signOutReason = null }
    }

    /**
     * The reason is recorded before the clear publishes signed out, so Log in finds it whenever it asks (D58),
     * and is rolled back when the session changed meanwhile: only a refresh that really ended the session explains it.
     */
    private suspend fun endSession(generation: Int, reason: SignOutReason?): Boolean = mutex.withLock {
        val previous = signOutReason
        if (reason != null) signOutReason = reason
        val cleared = storage.clear(ifGenerationIs = generation)
        if (!cleared) signOutReason = previous
        cleared
    }

    override suspend fun endRejectedSession(generation: Int, error: AuthError): Boolean = when (error) {
        AuthError.SessionExpired -> endSession(generation, SignOutReason.SessionExpired)
        AuthError.SignedOut -> endSession(generation, reason = null)
        else -> false
    }

    private suspend fun recordStatus(status: ChangeStatus) = mutex.withLock { changeStatus = status }

    /** A rejected session ends the session exactly like a refresh does (D16, D19); any other failure keeps it. */
    /** Runs [request] with the generation read before it, so a late answer can be dropped by the store. */
    private suspend fun <T> guarded(startedAt: Int? = null, request: suspend (generation: Int) -> T): T {
        val generation = startedAt ?: storage.generation()
        try {
            return request(generation)
        } catch (error: AuthError) {
            endRejectedSession(generation, error)
            if (error == AuthError.SessionExpired || error == AuthError.SignedOut) pendingEmailChange = null
            throw error
        }
    }
}

private const val AVATAR_CONTENT_TYPE = "image/jpeg"
private const val AVATAR_MAX_BYTES = 5 * 1024 * 1024
