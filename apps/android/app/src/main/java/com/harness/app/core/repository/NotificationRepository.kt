package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.services.network.notification.NotificationNetworkService
import com.harness.app.core.services.storage.SessionStorage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Throws [AuthError]; a rejected session is ended here, like in the user repository, so the root swaps to Log in (D59). */
internal interface NotificationRepository {
    /** The unread count shared by the Notifications tab badge and the list: set by each read of the list, zeroed by [markAllRead] (D36). */
    val unreadCount: StateFlow<Int>

    /** The 50 most recent notifications, with no side effect, and publishes their unread count. */
    suspend fun notifications(): NotificationFeed

    /** Marks every unread notification read; the unread count drops to 0 once the API has answered (D17). */
    suspend fun markAllRead()

    suspend fun settings(): NotificationSettings

    /** Saves the whole matrix and returns the saved one. */
    suspend fun updateSettings(settings: NotificationSettings): NotificationSettings

    /** Forgets the unread count: called when a signed-in flow starts, so a previous user's count never shows. */
    fun reset()
}

internal class DefaultNotificationRepository(
    private val networkService: NotificationNetworkService,
    private val storage: SessionStorage,
    private val users: UserRepository,
) : NotificationRepository {

    private val count = MutableStateFlow(0)
    override val unreadCount: StateFlow<Int> = count.asStateFlow()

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

    override fun reset() {
        count.value = 0
    }

    /** Writes the shared count only while [generation] is still the current session, so a late answer never shows on another user's badge. */
    private suspend fun publish(value: Int, generation: Int) {
        if (storage.generation() == generation) count.value = value
    }

    /**
     * Runs [request] with the generation read before it: a rejected session is ended by the user repository, the one owner
     * (so Log in explains an expired one), only if it is still the current one. Any other failure keeps the session.
     */
    private suspend fun <T> guarded(request: suspend (generation: Int) -> T): T {
        val generation = storage.generation()
        try {
            return request(generation)
        } catch (error: AuthError) {
            if (users.endRejectedSession(generation, error)) count.value = 0
            throw error
        }
    }
}
