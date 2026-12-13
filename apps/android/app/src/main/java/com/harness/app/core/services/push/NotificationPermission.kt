package com.harness.app.core.services.push

import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.harness.app.core.services.storage.KeyValueStore
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext
import java.io.IOException

/**
 * The system notification permission (`POST_NOTIFICATIONS`, runtime on Android 13+) and whether the app already asked
 * for it, which happens once, from the card on the first visit to the Notifications tab (D21).
 */
internal interface NotificationPermission {
    /** Whether notifications can be shown now. Always true below Android 13, where no permission is asked. */
    fun isGranted(): Boolean

    /** The card was answered ("Allow", "Not now" or the system dialog): it never shows again, and a refusal shows the blocked banner. */
    suspend fun hasAsked(): Boolean

    suspend fun markAsked()
}

internal class AndroidNotificationPermission(
    private val context: Context,
    private val store: KeyValueStore,
    private val dispatcher: CoroutineDispatcher,
) : NotificationPermission {

    override fun isGranted(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            context.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() ?: true

    override suspend fun hasAsked(): Boolean = withContext(dispatcher) { store.string(KEY_ASKED) != null }

    override suspend fun markAsked() {
        try {
            withContext(dispatcher) { store.write(mapOf(KEY_ASKED to "true")) }
        } catch (error: IOException) {
            // Not remembered: the card shows once more, which is harmless.
        }
    }
}

private const val KEY_ASKED = "permission_asked"
