package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.services.network.notification.NotificationNetworkService
import com.harness.app.core.services.push.PushAvailability
import com.harness.app.core.services.storage.SessionStorage
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Throws [AuthError]; a rejected session is ended here, like in the user repository, so the root swaps to Log in (D59). */
internal interface NotificationRepository {
    /** The unread count shared by the Notifications tab badge and the list: set by each read of the list, zeroed by [markAllRead] (D36). */
    val unreadCount: StateFlow<Int>

    /** One signal per change of the user's notifications reported by the live stream; a collector refreshes what it shows. */
    val changes: SharedFlow<Unit>

    /** The live stream reported a notifications change: emits on [changes]. */
    fun notifyChanged()

    /** The 50 most recent notifications, with no side effect, and publishes their unread count. */
    suspend fun notifications(): NotificationFeed

    /** Marks every unread notification read; the unread count drops to 0 once the API has answered (D17). */
    suspend fun markAllRead()

    suspend fun settings(): NotificationSettings

    /** Saves the whole matrix and returns the saved one. */
    suspend fun updateSettings(settings: NotificationSettings): NotificationSettings

    /** Sends the current FCM token for this session. Nothing happens when push is unavailable or no token could be read. */
    suspend fun registerPush()

    /** Sends a refreshed FCM [token]. Nothing happens without a stored session. */
    suspend fun registerPush(token: String)

    /** Removes this session's push registration (best effort at log out; the session cascade is the guarantee, AC25). */
    suspend fun unregisterPush()

    /** Whether a session is stored: a push is shown only then (AC25). */
    suspend fun hasSession(): Boolean

    /** Refreshes the unread count after a push; with no stored session nothing is requested. */
    suspend fun refreshUnreadCount()

    /** Forgets the unread count: called when a signed-in flow starts, so a previous user's count never shows. */
    fun reset()
}

internal class DefaultNotificationRepository(
    private val networkService: NotificationNetworkService,
    private val storage: SessionStorage,
    private val users: UserRepository,
    private val push: PushAvailability,
) : NotificationRepository {

    private val count = MutableStateFlow(0)

    override val unreadCount: StateFlow<Int> = count.asStateFlow()

    private val changeSignals = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    override val changes: SharedFlow<Unit> = changeSignals

    override fun notifyChanged() {
        changeSignals.tryEmit(Unit)
    }

    override suspend fun notifications(): NotificationFeed = guarded { generation ->
        networkService.notifications().also { publish(it.unreadCount, generation) }
    }

    override suspend fun markAllRead() = guarded { generation ->
        networkService.markAllRead()
        publish(0, generation)
    }

    override suspend fun settings(): NotificationSettings = guarded { _ -> networkService.settings() }

    override suspend fun updateSettings(settings: NotificationSettings): NotificationSettings =
        guarded { _ -> networkService.updateSettings(settings) }

    override suspend fun registerPush() {
        if (!push.isAvailable) return
        val token = push.token() ?: return
        guarded { networkService.registerPush(token) }
    }

    override suspend fun registerPush(token: String) {
        if (!push.isAvailable || !hasSession()) return
        guarded { networkService.registerPush(token) }
    }

    /** Not `guarded`: log out owns ending the session, so a rejected removal never records a sign-out reason. */
    override suspend fun unregisterPush() {
        if (!push.isAvailable) return
        networkService.unregisterPush()
    }

    override fun reset() {
        count.value = 0
    }

    /**
     * Writes the shared count only while [generation] is still the current session, so a late answer never shows on another
     * user's badge. The check and the write are not one atomic step: a clear landing between them is not excluded here.
     */
    private suspend fun publish(value: Int, generation: Int) {
        if (storage.generation() == generation) count.value = value
    }

    override suspend fun refreshUnreadCount() {
        // The generation is read first, then the session: the request belongs to the session found.
        val generation = storage.generation()
        if (!hasSession()) return
        guarded(generation) { networkService.notifications().also { publish(it.unreadCount, generation) } }
    }

    override suspend fun hasSession(): Boolean = try {
        storage.load() != null
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        false
    }

    /**
     * Runs [request] with the generation read before it: a rejected session is ended by the user repository, the one owner
     * (so Log in explains an expired one), only if it is still the current one. Any other failure keeps the session.
     */
    private suspend fun <T> guarded(request: suspend (generation: Int) -> T): T = guarded(storage.generation(), request)

    /**
     * A request sent with no token is not a rejected session: a `401` ends a session only when one was stored when the
     * request started, so it never bumps the generation under a sign in in flight.
     */
    private suspend fun <T> guarded(generation: Int, request: suspend (generation: Int) -> T): T {
        val hadSession = hasSession()
        try {
            return request(generation)
        } catch (error: AuthError) {
            if (hadSession && users.endRejectedSession(generation, error)) count.value = 0
            throw error
        }
    }
}
