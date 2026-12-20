package com.harness.app.mock.services.network

import com.harness.app.core.model.ProfileStreamEvent
import com.harness.app.core.services.network.event.EventNetworkService
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

/** Replays [eventsFlow] (a flow that throws plays a failing stream) and records every call in [calls]. */
internal class EventNetworkServiceMock : EventNetworkService {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls

    var eventsFlow: Flow<ProfileStreamEvent> = emptyFlow()

    sealed interface Call {
        data object ProfileEvents : Call
    }

    override fun profileEvents(): Flow<ProfileStreamEvent> {
        recordedCalls += Call.ProfileEvents
        return eventsFlow
    }
}
