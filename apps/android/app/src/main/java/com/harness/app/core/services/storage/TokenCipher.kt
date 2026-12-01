package com.harness.app.core.services.storage

import java.nio.ByteBuffer
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Seals the session token before it is stored, so JVM tests can use a fake (D16, D21). Both throw on failure. */
internal interface TokenCipher {
    fun encrypt(plaintext: String): String
    fun decrypt(ciphertext: String): String
}

/** Supplies the AES key; in the app an Android Keystore key that never leaves secure hardware. */
internal fun interface SecretKeyProvider {
    fun key(): SecretKey
}

/** AES-256-GCM; the output is Base64 of the 12-byte IV followed by the ciphertext and its 128-bit tag. */
internal class AesGcmTokenCipher(private val keyProvider: SecretKeyProvider) : TokenCipher {

    override fun encrypt(plaintext: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        // The provider picks a fresh random IV (the Keystore refuses a caller-supplied one).
        cipher.init(Cipher.ENCRYPT_MODE, keyProvider.key())
        val sealed = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        val bytes = ByteBuffer.allocate(cipher.iv.size + sealed.size).put(cipher.iv).put(sealed).array()
        return Base64.getEncoder().encodeToString(bytes)
    }

    override fun decrypt(ciphertext: String): String {
        val bytes = Base64.getDecoder().decode(ciphertext)
        require(bytes.size > IV_LENGTH) { "Ciphertext too short" }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, keyProvider.key(), GCMParameterSpec(TAG_LENGTH_BITS, bytes, 0, IV_LENGTH))
        return String(cipher.doFinal(bytes, IV_LENGTH, bytes.size - IV_LENGTH), Charsets.UTF_8)
    }
}

private const val TRANSFORMATION = "AES/GCM/NoPadding"
private const val IV_LENGTH = 12
private const val TAG_LENGTH_BITS = 128
