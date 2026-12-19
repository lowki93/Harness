package com.harness.app.mock.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.repository.NotificationRepository
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Answers [feed] and [settings] (or fails with [feedError], [markReadError], [settingsError], [updateError]) and records
 * every call in [calls]; [gate] holds a call in flight. Like the real repository, a read of the list publishes its unread
 * count and a mark-all-read sets it to 0; a save answers the matrix it was sent.
 */
internal class NotificationRepositoryMock(
    var feed: NotificationFeed = NotificationFeed(emptyList(), 0),
    var settings: NotificationSettings = NotificationSettings.AllOn,
    var feedError: AuthError? = null,
    var markReadError: AuthError? = null,
    var settingsError: AuthError? = null,
    var updateError: AuthError? = null,
    var pushError: AuthError? = null,
) : NotificationRepository {
    private val count = MutableStateFlow(0)
    override val unreadCount: StateFlow<Int> = count
    private val changeSignals = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    override val changes: SharedFlow<Unit> = changeSignals
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data object Notifications : Call
        data object MarkAllRead : Call
        data object Settings : Call
        data object Reset : Call
        data object RegisterPush : Call
        data class RegisterPushToken(val token: String) : Call
        data object UnregisterPush : Call
        data object RefreshUnreadCount : Call
        data object NotifyChanged : Call
        data class UpdateSettings(val settings: NotificationSettings) : Call
    }

    /** Sets the count a screen observes, as if another screen had published it. */
    fun publish(unread: Int) {
        count.value = unread
    }

    override suspend fun notifications(): NotificationFeed {
        recordedCalls += Call.Notifications
        gate?.await()
        feedError?.let { throw it }
        count.value = feed.unreadCount
        return feed
    }

    override suspend fun markAllRead() {
        recordedCalls += Call.MarkAllRead
        gate?.await()
        markReadError?.let { throw it }
        count.value = 0
    }

    override suspend fun settings(): NotificationSettings {
        recordedCalls += Call.Settings
        gate?.await()
        settingsError?.let { throw it }
        return settings
    }

    override suspend fun updateSettings(settings: NotificationSettings): NotificationSettings {
        recordedCalls += Call.UpdateSettings(settings)
        gate?.await()
        updateError?.let { throw it }
        this.settings = settings
        return settings
    }

    var signedIn = true

    override suspend fun hasSession(): Boolean = signedIn

    override suspend fun refreshUnreadCount() {
        recordedCalls += Call.RefreshUnreadCount
    }

    override fun notifyChanged() {
        recordedCalls += Call.NotifyChanged
        changeSignals.tryEmit(Unit)
    }

    override fun reset() {
        recordedCalls += Call.Reset
        count.value = 0
    }

    override suspend fun registerPush() {
        recordedCalls += Call.RegisterPush
        gate?.await()
        pushError?.let { throw it }
    }

    override suspend fun registerPush(token: String) {
        recordedCalls += Call.RegisterPushToken(token)
        gate?.await()
        pushError?.let { throw it }
    }

    override suspend fun unregisterPush() {
        recordedCalls += Call.UnregisterPush
        gate?.await()
        pushError?.let { throw it }
    }
}
