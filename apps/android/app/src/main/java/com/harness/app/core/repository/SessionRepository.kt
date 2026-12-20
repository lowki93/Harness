package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Device
import com.harness.app.core.services.network.session.SessionNetworkService
import com.harness.app.core.services.storage.SessionStorage
import kotlin.coroutines.cancellation.CancellationException

/** Throws [AuthError] only; a rejected session is ended here through the user repository, like the notification repository does (D59). */
internal interface SessionRepository {
    /** The signed-in devices, this one first. */
    suspend fun devices(): List<Device>

    suspend fun logOutDevice(id: String)

    suspend fun logOutOtherDevices()
}

internal class DefaultSessionRepository(
    private val networkService: SessionNetworkService,
    private val storage: SessionStorage,
    private val users: UserRepository,
) : SessionRepository {

    override suspend fun devices(): List<Device> = guarded { networkService.devices() }

    override suspend fun logOutDevice(id: String) = guarded { networkService.logOutDevice(id) }

    override suspend fun logOutOtherDevices() = guarded { networkService.logOutOtherDevices() }

    /**
     * Runs [request] with the generation read before it: a rejected session is ended by the user repository, the one owner
     * (so Log in explains an expired one), only if it is still the current one. Any other failure keeps the session.
     * A request sent with no stored session is not a rejected one, so it never bumps the generation under a sign in in flight.
     */
    private suspend fun <T> guarded(request: suspend () -> T): T {
        val generation = storage.generation()
        val hadSession = hasSession()
        try {
            return request()
        } catch (error: AuthError) {
            if (hadSession) users.endRejectedSession(generation, error)
            throw error
        }
    }

    private suspend fun hasSession(): Boolean = try {
        storage.load() != null
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        false
    }
}
