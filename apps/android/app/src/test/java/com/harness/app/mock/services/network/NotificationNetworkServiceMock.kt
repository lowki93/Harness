package com.harness.app.mock.services.network

import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.services.network.notification.NotificationNetworkService
import kotlinx.coroutines.CompletableDeferred

/**
 * Replays fixed results and records every call in [calls]; [gate] holds a call in flight until completed.
 * [feedResult] answers the list (read when the call starts), [markReadResult] the mark-all-read, [settingsResult] the read and [updateResult] the save, [pushResult] both push registration calls ([unregisterResult] overrides the removal).
 */
internal class NotificationNetworkServiceMock(
    var feedResult: Result<NotificationFeed> = Result.success(NotificationFeed(emptyList(), 0)),
    private val markReadResult: Result<Unit> = Result.success(Unit),
    private val settingsResult: Result<NotificationSettings> = Result.success(NotificationSettings.AllOn),
    private val updateResult: Result<NotificationSettings>? = null,
    private val pushResult: Result<Unit> = Result.success(Unit),
    private val unregisterResult: Result<Unit> = pushResult,
) : NotificationNetworkService {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data object Notifications : Call
        data object MarkAllRead : Call
        data object Settings : Call
        data class UpdateSettings(val settings: NotificationSettings) : Call
        data class RegisterPush(val token: String) : Call
        data object UnregisterPush : Call
    }

    override suspend fun notifications(): NotificationFeed {
        recordedCalls += Call.Notifications
        // Read before the hold, so a result swapped while the call is in flight does not change this answer.
        val result = feedResult
        gate?.await()
        return result.getOrThrow()
    }

    override suspend fun markAllRead() {
        recordedCalls += Call.MarkAllRead
        gate?.await()
        markReadResult.getOrThrow()
    }

    override suspend fun settings(): NotificationSettings {
        recordedCalls += Call.Settings
        gate?.await()
        return settingsResult.getOrThrow()
    }

    /** Answers [updateResult], or echoes the matrix it was sent. */
    override suspend fun updateSettings(settings: NotificationSettings): NotificationSettings {
        recordedCalls += Call.UpdateSettings(settings)
        gate?.await()
        return updateResult?.getOrThrow() ?: settings
    }

    override suspend fun registerPush(token: String) {
        recordedCalls += Call.RegisterPush(token)
        gate?.await()
        pushResult.getOrThrow()
    }

    override suspend fun unregisterPush() {
        recordedCalls += Call.UnregisterPush
        gate?.await()
        unregisterResult.getOrThrow()
    }
}
