package com.harness.app.mock.services.storage

import com.harness.app.core.services.storage.SecretKeyProvider
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * A software AES key standing in for the Keystore one. [key] `null` is a lost key; [existingKeyError] simulates a
 * Keystore failure when looking it up. [createdKeys] counts the keys created on first use.
 */
internal class SecretKeyProviderFake(var key: SecretKey? = newAesKey()) : SecretKeyProvider {
    var existingKeyError: Exception? = null
    var createdKeys = 0
        private set

    override fun key(): SecretKey = key ?: newAesKey().also {
        createdKeys++
        key = it
    }

    override fun existingKey(): SecretKey? {
        existingKeyError?.let { throw it }
        return key
    }
}

internal fun newAesKey(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
