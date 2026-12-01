package com.harness.app.core.services.storage

import com.harness.app.mock.services.storage.SecretKeyProviderFake
import com.harness.app.mock.services.storage.newAesKey
import java.security.KeyStoreException
import java.security.UnrecoverableKeyException
import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

/** The Keystore only supplies the key; the AES-GCM framing runs on the JVM with a software key. */
@RunWith(Enclosed::class)
class AesGcmTokenCipherTests {

    class RoundTrip {
        private val cipher = AesGcmTokenCipher(SecretKeyProviderFake())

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
        fun givenNoKeyYet_whenEncrypting_thenCreatesOne() {
            val keys = SecretKeyProviderFake(key = null)

            AesGcmTokenCipher(keys).encrypt("tok_abc123")

            assertEquals(1, keys.createdKeys)
        }
    }

    /** Stored data that can never be read again is an [UnrecoverableTokenException]: the session is gone (D44). */
    class Unrecoverable {
        private val keys = SecretKeyProviderFake()
        private val cipher = AesGcmTokenCipher(keys)
        private val sealed = cipher.encrypt("tok_abc123")

        @Test
        fun givenTamperedCiphertext_whenDecrypting_thenThrowsUnrecoverable() {
            val bytes = Base64.getDecoder().decode(sealed)
            bytes[bytes.lastIndex] = (bytes[bytes.lastIndex].toInt() xor 1).toByte()

            val error = runCatching { cipher.decrypt(Base64.getEncoder().encodeToString(bytes)) }.exceptionOrNull()

            assertTrue("$error", error is UnrecoverableTokenException)
        }

        @Test
        fun givenAnotherKey_whenDecrypting_thenThrowsUnrecoverable() {
            val error = runCatching { AesGcmTokenCipher(SecretKeyProviderFake(newAesKey())).decrypt(sealed) }
                .exceptionOrNull()

            assertTrue("$error", error is UnrecoverableTokenException)
        }

        @Test
        fun givenTruncatedCiphertext_whenDecrypting_thenThrowsUnrecoverable() {
            val error = runCatching { cipher.decrypt(Base64.getEncoder().encodeToString(ByteArray(4))) }
                .exceptionOrNull()

            assertTrue("$error", error is UnrecoverableTokenException)
        }

        @Test
        fun givenCiphertextThatIsNotBase64_whenDecrypting_thenThrowsUnrecoverable() {
            val error = runCatching { cipher.decrypt("not base64 !") }.exceptionOrNull()

            assertTrue("$error", error is UnrecoverableTokenException)
        }

        @Test
        fun givenTheKeyIsGone_whenDecrypting_thenThrowsUnrecoverableAndCreatesNoKey() {
            keys.key = null

            val error = runCatching { cipher.decrypt(sealed) }.exceptionOrNull()

            assertTrue("$error", error is UnrecoverableTokenException)
            assertEquals(0, keys.createdKeys)
        }

        @Test
        fun givenTheKeyCannotBeRecovered_whenDecrypting_thenThrowsUnrecoverable() {
            keys.existingKeyError = UnrecoverableKeyException("key invalidated")

            val error = runCatching { cipher.decrypt(sealed) }.exceptionOrNull()

            assertTrue("$error", error is UnrecoverableTokenException)
        }
    }

    class TransientError {
        @Test
        fun givenTheKeystoreFails_whenDecrypting_thenTheErrorIsNotUnrecoverable() {
            val keys = SecretKeyProviderFake()
            val cipher = AesGcmTokenCipher(keys)
            val sealed = cipher.encrypt("tok_abc123")
            keys.existingKeyError = KeyStoreException("keystore busy")

            val error = runCatching { cipher.decrypt(sealed) }.exceptionOrNull()

            assertTrue("$error", error is KeyStoreException)
        }
    }
}
