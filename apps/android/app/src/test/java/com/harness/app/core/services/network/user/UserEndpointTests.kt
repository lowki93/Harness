package com.harness.app.core.services.network.user

import com.harness.app.core.services.network.HttpMethod
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UserEndpointTests {
    @Test
    fun givenMe_thenGetsTheCurrentUserWithAuthentication() {
        val endpoint = UserEndpoint.Me

        assertEquals("/v1/users/me", endpoint.path)
        assertEquals(HttpMethod.GET, endpoint.method)
        assertNull(endpoint.body)
        assertTrue(endpoint.requiresAuthentication)
    }
}
