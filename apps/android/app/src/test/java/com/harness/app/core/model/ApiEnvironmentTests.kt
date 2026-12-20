package com.harness.app.core.model

import org.junit.Assert.assertEquals
import org.junit.Test

class ApiEnvironmentTests {

    @Test
    fun givenStaging_thenTheWebOriginIsTheApiHostWithoutItsApiPrefix() {
        assertEquals("https://harness-staging.kevinbudain.fr", ApiEnvironment.Staging.webUrl)
    }

    @Test
    fun givenDev_thenTheWebOriginIsTheTunnelOrigin() {
        assertEquals(ApiEnvironment.Dev.baseUrl.removeSuffix("/api"), ApiEnvironment.Dev.webUrl)
    }
}
