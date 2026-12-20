package com.harness.app.core.services.network.passkey

import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.mock.fixtures.fixture
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PasskeyApiModelTests {

    @Test
    fun givenTwoPasskeys_whenMapping_thenTwoFactorIsOnWithTwoPasskeys() {
        val model = Json { ignoreUnknownKeys = true }.decodeFromString<PasskeysApiModel>(fixture("passkeys.json").decodeToString())

        assertEquals(TwoFactorStatus(passkeyCount = 2), model.toModel())
        assertTrue(model.toModel().isEnabled)
    }

    @Test
    fun givenNoPasskey_whenMapping_thenTwoFactorIsOff() {
        val model = Json { ignoreUnknownKeys = true }.decodeFromString<PasskeysApiModel>(fixture("passkeys-empty.json").decodeToString())

        assertEquals(TwoFactorStatus(passkeyCount = 0), model.toModel())
        assertFalse(model.toModel().isEnabled)
    }
}
