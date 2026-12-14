package com.harness.app.core.services.push

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.harness.app.app.HarnessApplication
import com.harness.app.core.model.AuthError
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Receives FCM callbacks on a Firebase worker thread, so blocking here is fine, within the time the system allows.
 * Never started when the build has no `google-services.json` (D39). Tokens are never logged.
 */
class HarnessMessagingService : FirebaseMessagingService() {

    private val dependencies get() = (application as HarnessApplication).dependencies

    /** A refreshed token goes to the API for the current session (AC23); without a session nothing is sent. */
    override fun onNewToken(token: String) {
        val repository = dependencies.makeNotificationRepository()
        runBlocking {
            withTimeoutOrNull(WORK_TIMEOUT_MS) {
                try {
                    repository.registerPush(token)
                } catch (error: AuthError) {
                    // The next launch registers the current token again.
                }
            }
        }
    }

    /** The decision to show and refresh lives in [PushReceiver] (AC25); this only bounds it in time. */
    override fun onMessageReceived(message: RemoteMessage) {
        val receiver = PushReceiver(dependencies.makeNotificationRepository(), dependencies.makePushNotificationPresenter())
        runBlocking { withTimeoutOrNull(WORK_TIMEOUT_MS) { receiver.receive(message.data) } }
    }
}

private const val WORK_TIMEOUT_MS = 15_000L
