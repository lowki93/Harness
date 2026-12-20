package com.harness.app.core.services.network.passkey

import com.harness.app.core.services.network.HttpMethod
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class PasskeyEndpointTests {

    class Passkeys {
        @Test
        fun givenPasskeys_thenGetsTheListAuthenticatedWithNoBody() {
            val endpoint = PasskeyEndpoint.Passkeys

            assertEquals("/v1/passkeys", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertNull(endpoint.body)
        }
    }
}
