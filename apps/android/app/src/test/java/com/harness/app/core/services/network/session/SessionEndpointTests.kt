package com.harness.app.core.services.network.session

import com.harness.app.core.services.network.HttpMethod
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class SessionEndpointTests {

    class Sessions {
        @Test
        fun givenSessions_thenGetsTheListAuthenticated() {
            val endpoint = SessionEndpoint.Sessions

            assertEquals("/v1/sessions", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }

    class LogOut {
        @Test
        fun givenLogOutSession_thenPostsToTheSessionIdWithNoBodyAuthenticated() {
            val endpoint = SessionEndpoint.LogOut("ses_other")

            assertEquals("/v1/sessions/ses_other/log-out", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }

    class LogOutOthers {
        @Test
        fun givenLogOutOtherSessions_thenPostsWithNoBodyAuthenticated() {
            val endpoint = SessionEndpoint.LogOutOthers

            assertEquals("/v1/sessions/log-out-others", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }
}
