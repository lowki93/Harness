package com.harness.app.mock.services.network

import com.harness.app.core.model.Device
import com.harness.app.core.services.network.session.SessionNetworkService
import kotlinx.coroutines.CompletableDeferred

/**
 * Replays a fixed result and records every call in [calls]; [gate] holds a call in flight until completed.
 * [devicesResult] answers the device list, [actionResult] the log outs.
 */
internal class SessionNetworkServiceMock(
    private val devicesResult: Result<List<Device>> = Result.success(emptyList()),
    private val actionResult: Result<Unit> = Result.success(Unit),
) : SessionNetworkService {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data object Devices : Call
        data class LogOutDevice(val id: String) : Call
        data object LogOutOtherDevices : Call
    }

    override suspend fun devices(): List<Device> {
        recordedCalls += Call.Devices
        gate?.await()
        return devicesResult.getOrThrow()
    }

    override suspend fun logOutDevice(id: String) {
        recordedCalls += Call.LogOutDevice(id)
        gate?.await()
        actionResult.getOrThrow()
    }

    override suspend fun logOutOtherDevices() {
        recordedCalls += Call.LogOutOtherDevices
        gate?.await()
        actionResult.getOrThrow()
    }
}
