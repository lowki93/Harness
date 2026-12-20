package com.harness.app.core.services.network.event

import com.harness.app.core.services.network.HttpMethod
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class EventEndpointTests {

    class Events {
        @Test
        fun givenEvents_thenGetsTheStreamAuthenticatedAcceptingEventStream() {
            val endpoint = EventEndpoint.Events

            assertEquals("/v1/events", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals("text/event-stream", endpoint.headers["Accept"])
        }
    }
}
