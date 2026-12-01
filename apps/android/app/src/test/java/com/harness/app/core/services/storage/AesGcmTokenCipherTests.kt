package com.harness.app.core.services.storage

import java.util.Base64
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Keystore only supplies the key; the AES-GCM framing runs on the JVM with a software key. */
class AesGcmTokenCipherTests {
    private val key: SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val cipher = AesGcmTokenCipher { key }

    @Test
    fun givenToken_whenEncryptingThenDecrypting_thenReturnsIt() {
        assertEquals("tok_abc123", cipher.decrypt(cipher.encrypt("tok_abc123")))
    }

    @Test
    fun givenToken_whenEncrypted_thenTheCiphertextDoesNotContainIt() {
        val sealed = cipher.encrypt("tok_abc123")

        assertFalse(sealed.contains("tok_abc123"))
        assertFalse(String(Base64.getDecoder().decode(sealed)).contains("tok_abc123"))
    }

    @Test
    fun givenSameToken_whenEncryptedTwice_thenUsesAFreshIv() {
        assertNotEquals(cipher.encrypt("tok_abc123"), cipher.encrypt("tok_abc123"))
    }

    @Test
    fun givenTamperedCiphertext_whenDecrypting_thenThrows() {
        val bytes = Base64.getDecoder().decode(cipher.encrypt("tok_abc123"))
        bytes[bytes.lastIndex] = (bytes[bytes.lastIndex].toInt() xor 1).toByte()

        val error = runCatching { cipher.decrypt(Base64.getEncoder().encodeToString(bytes)) }.exceptionOrNull()

        assertTrue(error != null)
    }

    @Test
    fun givenAnotherKey_whenDecrypting_thenThrows() {
        val other = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
        val sealed = cipher.encrypt("tok_abc123")

        val error = runCatching { AesGcmTokenCipher { other }.decrypt(sealed) }.exceptionOrNull()

        assertTrue(error != null)
    }

    @Test
    fun givenTruncatedCiphertext_whenDecrypting_thenThrows() {
        val error = runCatching { cipher.decrypt(Base64.getEncoder().encodeToString(ByteArray(4))) }.exceptionOrNull()

        assertTrue(error != null)
    }
}
