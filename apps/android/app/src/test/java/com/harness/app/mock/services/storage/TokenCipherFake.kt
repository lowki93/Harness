package com.harness.app.mock.services.storage

import com.harness.app.core.services.storage.TokenCipher
import java.security.GeneralSecurityException

/** Reversible stand-in for the Keystore cipher; [decryptError] simulates an unreadable key. */
internal class TokenCipherFake : TokenCipher {
    var decryptError: Exception? = null
    var encryptError: Exception? = null

    override fun encrypt(plaintext: String): String {
        encryptError?.let { throw it }
        return "sealed:" + plaintext.reversed()
    }

    override fun decrypt(ciphertext: String): String {
        decryptError?.let { throw it }
        if (!ciphertext.startsWith("sealed:")) throw GeneralSecurityException("not sealed")
        return ciphertext.removePrefix("sealed:").reversed()
    }
}
