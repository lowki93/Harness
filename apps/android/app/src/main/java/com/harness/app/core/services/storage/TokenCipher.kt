package com.harness.app.core.services.storage

import android.security.keystore.KeyPermanentlyInvalidatedException
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.security.UnrecoverableKeyException
import java.util.Base64
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Seals the session token before it is stored, so JVM tests can use a fake (D16, D21). Both throw on failure. */
internal interface TokenCipher {
    fun encrypt(plaintext: String): String
    fun decrypt(ciphertext: String): String
}

/**
 * The stored token can never be read again: its key is gone or permanently invalidated, or the stored data is
 * corrupt. Unlike a transient Keystore error, it means there is no session any more (D44).
 */
internal class UnrecoverableTokenException(cause: Throwable? = null) :
    GeneralSecurityException("The stored token can no longer be decrypted", cause)

/** Supplies the AES key; in the app an Android Keystore key that never leaves secure hardware. */
internal interface SecretKeyProvider {
    /** The key, created on first use: encryption only. */
    fun key(): SecretKey

    /** The existing key, `null` when there is none: decryption never creates a key. */
    fun existingKey(): SecretKey?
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

    /**
     * Throws [UnrecoverableTokenException] when the token can never be read again (no key, invalidated key, corrupt
     * data); any other error (the Keystore failing for now) propagates as is.
     */
    override fun decrypt(ciphertext: String): String {
        val bytes = try {
            Base64.getDecoder().decode(ciphertext)
        } catch (error: IllegalArgumentException) {
            throw UnrecoverableTokenException(error)
        }
        if (bytes.size <= IV_LENGTH) throw UnrecoverableTokenException()
        val key = try {
            keyProvider.existingKey()
        } catch (error: UnrecoverableKeyException) {
            throw UnrecoverableTokenException(error)
        } ?: throw UnrecoverableTokenException()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        try {
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_LENGTH_BITS, bytes, 0, IV_LENGTH))
            return String(cipher.doFinal(bytes, IV_LENGTH, bytes.size - IV_LENGTH), Charsets.UTF_8)
        } catch (error: KeyPermanentlyInvalidatedException) {
            throw UnrecoverableTokenException(error)
        } catch (error: AEADBadTagException) {
            // A wrong key (a new one after the old was lost) or tampered data: the tag never matches again.
            throw UnrecoverableTokenException(error)
        }
    }
}

private const val TRANSFORMATION = "AES/GCM/NoPadding"
private const val IV_LENGTH = 12
private const val TAG_LENGTH_BITS = 128
