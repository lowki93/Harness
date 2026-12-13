package com.harness.app.core.services.push

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlin.coroutines.cancellation.CancellationException
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Whether push works in this build, and the FCM token when it does (D11, D39). Push needs `app/google-services.json`
 * at build time; without it Firebase is not initialised and push is simply unavailable (AC29). Tokens are never logged.
 */
internal interface PushAvailability {
    val isAvailable: Boolean

    /** The current FCM token; `null` when push is unavailable or the token could not be read. */
    suspend fun token(): String?

    /** Deletes the FCM token on this device, best effort, so a logged-out device stops getting pushes (AC25). */
    suspend fun deleteToken()
}

internal class FirebasePushAvailability(private val context: Context) : PushAvailability {

    override val isAvailable: Boolean get() = FirebaseApp.getApps(context).isNotEmpty()

    override suspend fun token(): String? {
        if (!isAvailable) return null
        return try {
            suspendCancellableCoroutine { continuation ->
                FirebaseMessaging.getInstance().token
                    .addOnSuccessListener { token -> continuation.resume(token) }
                    .addOnFailureListener { continuation.resume(null) }
                    .addOnCanceledListener { continuation.resume(null) }
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            null
        }
    }

    override suspend fun deleteToken() {
        if (!isAvailable) return
        try {
            suspendCancellableCoroutine { continuation ->
                FirebaseMessaging.getInstance().deleteToken()
                    .addOnCompleteListener { continuation.resume(Unit) }
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            // Best effort: the server drops a dead token when FCM answers UNREGISTERED.
        }
    }
}
