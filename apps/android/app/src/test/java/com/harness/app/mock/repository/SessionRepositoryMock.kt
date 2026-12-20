package com.harness.app.mock.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Device
import com.harness.app.core.repository.SessionRepository
import kotlinx.coroutines.CompletableDeferred

/** [devices] answers the device list; every call is recorded in [calls] and fails with [actionError] when set; [gate] keeps one in flight. */
internal class SessionRepositoryMock(
    var devices: List<Device> = emptyList(),
    var actionError: AuthError? = null,
) : SessionRepository {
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
        actionError?.let { throw it }
        return devices
    }

    override suspend fun logOutDevice(id: String) {
        recordedCalls += Call.LogOutDevice(id)
        gate?.await()
        actionError?.let { throw it }
    }

    override suspend fun logOutOtherDevices() {
        recordedCalls += Call.LogOutOtherDevices
        gate?.await()
        actionError?.let { throw it }
    }
}
