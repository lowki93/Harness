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
) : NotificationRepository {

    private val count = MutableStateFlow(0)
    override val unreadCount: StateFlow<Int> = count.asStateFlow()

    override suspend fun notifications(): NotificationFeed = guarded {
        networkService.notifications().also { count.value = it.unreadCount }
    }

    override suspend fun markAllRead() = guarded {
        networkService.markAllRead()
        count.value = 0
    }

    override suspend fun settings(): NotificationSettings = guarded { networkService.settings() }

    override suspend fun updateSettings(settings: NotificationSettings): NotificationSettings =
        guarded { networkService.updateSettings(settings) }

    override fun reset() {
        count.value = 0
    }

    /**
     * Runs [request] with the generation read before it: a rejected session is cleared only if it is still the current one,
     * so a late answer never signs out a newer session. Any other failure keeps the session.
     */
    private suspend fun <T> guarded(request: suspend () -> T): T {
        val generation = storage.generation()
        try {
            return request()
        } catch (error: AuthError) {
            if (error == AuthError.SessionExpired || error == AuthError.SignedOut) {
                count.value = 0
                storage.clear(ifGenerationIs = generation)
            }
            throw error
        }
    }
}
