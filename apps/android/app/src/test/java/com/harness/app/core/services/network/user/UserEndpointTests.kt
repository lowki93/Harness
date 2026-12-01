package com.harness.app.core.services.network.user

import com.harness.app.core.services.network.HttpMethod
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class UserEndpointTests {

    class Me {
        @Test
        fun givenMe_whenBuildingTheRequest_thenGetsTheCurrentUserWithAuthentication() {
            val endpoint = UserEndpoint.Me

            assertEquals("/v1/users/me", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }
}
