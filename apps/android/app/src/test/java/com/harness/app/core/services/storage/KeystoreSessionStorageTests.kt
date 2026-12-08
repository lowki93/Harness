@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.services.storage

import com.harness.app.core.model.Profile
import com.harness.app.core.model.Session
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.User
import com.harness.app.mock.services.storage.KeyValueStoreFake
import com.harness.app.mock.services.storage.TokenCipherFake
import java.security.GeneralSecurityException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private const val TOKEN_KEY = "session.token"
private const val EMAIL_KEY = "session.email"

private val session = Session(token = "tok_abc123", email = "ada@example.com")
private val signedIn = SessionState.SignedIn(User("ada@example.com"))

/** A store, a cipher and the storage under test, on a test dispatcher. */
private class Subject(initial: Map<String, String> = emptyMap()) {
    val store = KeyValueStoreFake(initial)
    val cipher = TokenCipherFake()
    val storage = KeystoreSessionStorage(store, cipher, UnconfinedTestDispatcher())
}

/** What a session saved by the app looks like on disk. */
private val storedSession = mapOf(TOKEN_KEY to TokenCipherFake().encrypt("tok_abc123"), EMAIL_KEY to "ada@example.com")

private val profile = Profile("ada@example.com", "ada", "Ada Lovelace", null)

@RunWith(Enclosed::class)
class KeystoreSessionStorageTests {

    class UpdateEmail {
        private val subject = Subject(storedSession)
        private val storage = subject.storage

        @Test
        fun givenASession_whenUpdatingTheEmail_thenKeepsTheTokenAndTheGeneration() = runTest {
            val generation = storage.generation()

            val updated = storage.updateEmail("new@example.com", ifGenerationIs = generation)

            assertTrue(updated)
            assertEquals(generation, storage.generation())
            assertEquals(Session("tok_abc123", "new@example.com"), storage.load())
            assertEquals("new@example.com", subject.store.string(EMAIL_KEY))
        }

        @Test
        fun givenASession_whenUpdatingTheEmail_thenPublishesTheNewUser() = runTest {
            val states = storage.states()

            storage.updateEmail("new@example.com", ifGenerationIs = storage.generation())

            assertEquals(SessionState.SignedIn(User("new@example.com")), states.value)
        }

        @Test
        fun givenAnEmailUpdate_whenSavingAProfileWithThePreviousGeneration_thenItIsAccepted() = runTest {
            val generation = storage.generation()
            storage.updateEmail("new@example.com", ifGenerationIs = generation)

            assertTrue(storage.saveProfile(profile, generation))
            assertEquals(profile, storage.profileStates().value)
        }

        @Test
        fun givenASessionReplacedMeanwhile_whenUpdatingTheEmail_thenNothingChanges() = runTest {
            val generation = storage.generation()
            storage.clear()
            storage.save(Session("tok_newer", "bob@example.com"))

            val updated = storage.updateEmail("new@example.com", ifGenerationIs = generation)

            assertFalse(updated)
            assertEquals(Session("tok_newer", "bob@example.com"), storage.load())
        }
    }

    class ProfileStore {
        private val subject = Subject()
        private val storage = subject.storage

        @Test
        fun givenNothingSaved_whenReadingProfileStates_thenNull() {
            assertNull(storage.profileStates().value)
        }

        @Test
        fun givenASavedProfile_whenReadingProfileStates_thenPublishesIt() = runTest {
            storage.save(session)

            storage.saveProfile(profile, storage.generation())

            assertEquals(profile, storage.profileStates().value)
        }

        @Test
        fun givenASecondProfile_whenSaving_thenPublishesTheLatest() = runTest {
            val changed = profile.copy(username = "countess")
            storage.save(session)
            storage.saveProfile(profile, storage.generation())

            storage.saveProfile(changed, storage.generation())

            assertEquals(changed, storage.profileStates().value)
        }

        @Test
        fun givenASavedProfile_whenClearing_thenItIsGone() = runTest {
            storage.save(session)
            storage.saveProfile(profile, storage.generation())

            storage.clear()

            assertNull(storage.profileStates().value)
        }

        @Test
        fun givenASavedProfile_whenClearingIfTheGenerationMatches_thenItIsGone() = runTest {
            storage.save(session)
            storage.saveProfile(profile, storage.generation())

            storage.clear(ifGenerationIs = storage.generation())

            assertNull(storage.profileStates().value)
        }

        @Test
        fun givenASavedProfile_whenTheSessionIsSavedAgain_thenTheProfileStays() = runTest {
            storage.save(session)
            storage.saveProfile(profile, storage.generation())

            storage.save(session.copy(email = "new@example.com"))

            assertEquals(profile, storage.profileStates().value)
        }

        @Test
        fun givenTheSessionWasCleared_whenALateProfileArrives_thenItIsDropped() = runTest {
            storage.save(session)
            val startedAt = storage.generation()
            storage.clear()

            val saved = storage.saveProfile(profile, startedAt)

            assertFalse(saved)
            assertNull(storage.profileStates().value)
        }

        @Test
        fun givenAnotherUserSignedInMeanwhile_whenALateProfileArrives_thenItIsDropped() = runTest {
            storage.save(session)
            val startedAt = storage.generation()
            storage.clear()
            storage.save(session.copy(email = "grace@example.com"))

            val saved = storage.saveProfile(profile, startedAt)

            assertFalse(saved)
            assertNull(storage.profileStates().value)
        }

        @Test
        fun givenTheCurrentGeneration_whenSavingAProfile_thenItReportsSaved() = runTest {
            storage.save(session)

            val saved = storage.saveProfile(profile, storage.generation())

            assertTrue(saved)
        }

        @Test
        fun givenAProfile_whenSaving_thenNothingIsWrittenToTheStore() = runTest {
            storage.save(session)
            val before = subject.store.values

            storage.saveProfile(profile, storage.generation())

            assertEquals(before, subject.store.values)
        }

        @Test
        fun givenCollectors_whenTheProfileChangesAndIsCleared_thenTheyReceiveEachState() = runTest(UnconfinedTestDispatcher()) {
            storage.save(session)
            val received = mutableListOf<Profile?>()
            val job = launch { storage.profileStates().collect { received += it } }

            storage.saveProfile(profile, storage.generation())
            storage.clear()
            job.cancel()

            assertEquals(listOf(null, profile, null), received)
        }
    }

    class LoadAndSave {
        private val subject = Subject()
        private val storage = subject.storage

        @Test
        fun givenNothingStored_whenLoading_thenNull() = runTest {
            assertNull(storage.load())
        }

        @Test
        fun givenSavedSession_whenLoading_thenReturnsIt() = runTest {
            storage.save(session)

            assertEquals(session, storage.load())
        }

        @Test
        fun givenSavedSession_thenTheTokenIsStoredEncryptedAndTheEmailBesideIt() = runTest {
            storage.save(session)

            assertFalse(subject.store.values.getValue(TOKEN_KEY).contains("tok_abc123"))
            assertEquals("ada@example.com", subject.store.values[EMAIL_KEY])
        }

        @Test
        fun givenSavedTwice_whenLoading_thenReturnsTheLatest() = runTest {
            val latest = Session(token = "tok_new", email = "bob@example.com")
            storage.save(session)
            storage.save(latest)

            assertEquals(latest, storage.load())
        }

        @Test
        fun givenSavedSession_whenClearing_thenLoadIsNullAndNothingIsLeft() = runTest {
            storage.save(session)

            storage.clear()

            assertNull(storage.load())
            assertTrue(subject.store.values.isEmpty())
        }

        @Test
        fun givenEncryptionFails_whenSaving_thenThrowsAndStoresNothing() = runTest {
            subject.cipher.encryptError = GeneralSecurityException("no key")

            val error = runCatching { storage.save(session) }.exceptionOrNull()

            assertTrue(error is GeneralSecurityException)
            assertTrue(subject.store.values.isEmpty())
        }

        @Test
        fun givenWriteFails_whenSaving_thenThrows() = runTest {
            subject.store.failWrites = true

            val error = runCatching { storage.save(session) }.exceptionOrNull()

            assertTrue(error != null)
        }
    }

    class HalfSession {
        @Test
        fun givenTokenWithoutEmail_whenLoading_thenNullAndTheTokenIsRemoved() = runTest {
            val subject = Subject(mapOf(TOKEN_KEY to storedSession.getValue(TOKEN_KEY)))

            assertNull(subject.storage.load())
            assertTrue(subject.store.values.isEmpty())
        }

        @Test
        fun givenEmailWithoutToken_whenLoading_thenNullAndTheEmailIsRemoved() = runTest {
            val subject = Subject(mapOf(EMAIL_KEY to "ada@example.com"))

            assertNull(subject.storage.load())
            assertTrue(subject.store.values.isEmpty())
        }

        @Test
        fun givenTokenWithoutEmail_whenReadingTheToken_thenNullSoItIsNeverSent() = runTest {
            val subject = Subject(mapOf(TOKEN_KEY to storedSession.getValue(TOKEN_KEY)))

            assertNull(subject.storage.token())
        }
    }

    /** A transient error (the Keystore failing for now) never signs the user out (D44). */
    class ReadError {
        private val subject = Subject(storedSession).apply {
            cipher.decryptError = GeneralSecurityException("keystore busy")
        }

        @Test
        fun givenUndecryptableToken_whenLoading_thenThrowsAndKeepsTokenAndEmail() = runTest {
            val error = runCatching { subject.storage.load() }.exceptionOrNull()

            assertTrue(error is GeneralSecurityException)
            assertEquals(storedSession, subject.store.values)
        }

        @Test
        fun givenUndecryptableToken_whenReadingTheToken_thenThrows() = runTest {
            val error = runCatching { subject.storage.token() }.exceptionOrNull()

            assertTrue(error is GeneralSecurityException)
        }

        @Test
        fun givenUndecryptableTokenAndStoredEmail_whenReadingStates_thenSignedInFromTheEmail() = runTest {
            assertEquals(signedIn, subject.storage.states().value)
            assertEquals(storedSession, subject.store.values)
        }
    }

    /** A token that can never be read again (key lost or invalidated, corrupt data) is a missing session (D44). */
    class UnrecoverableToken {
        private val subject = Subject(storedSession).apply { cipher.decryptError = UnrecoverableTokenException() }

        @Test
        fun givenUnrecoverableToken_whenLoading_thenNullAndTheSessionIsRemoved() = runTest {
            assertNull(subject.storage.load())
            assertTrue(subject.store.values.isEmpty())
        }

        @Test
        fun givenUnrecoverableToken_whenReadingStates_thenSignedOutAndTheSessionIsRemoved() = runTest {
            assertEquals(SessionState.SignedOut, subject.storage.states().value)
            assertTrue(subject.store.values.isEmpty())
        }

        @Test
        fun givenUnrecoverableToken_whenReadingTheToken_thenNullAndTheSessionIsRemoved() = runTest {
            assertNull(subject.storage.token())
            assertTrue(subject.store.values.isEmpty())
        }

        @Test
        fun givenSignedInSubscriber_whenTheTokenTurnsUnrecoverable_thenSeesSignedOut() = runTest {
            val subject = Subject(storedSession)
            val states = subject.storage.states()
            subject.cipher.decryptError = UnrecoverableTokenException()

            subject.storage.load()

            assertEquals(SessionState.SignedOut, states.value)
        }
    }

    /** A clear whose commit failed leaves the session on disk: this process never reads it again (AC11). */
    class FailedClear {
        private val subject = Subject(storedSession)

        @Test
        fun givenClearCommitFailed_whenLoading_thenNull() = runTest {
            subject.store.failWrites = true
            subject.storage.clear()

            assertNull(subject.storage.load())
        }

        @Test
        fun givenClearCommitFailed_whenReadingTheToken_thenNull() = runTest {
            subject.store.failWrites = true
            subject.storage.clear()

            assertNull(subject.storage.token())
        }

        @Test
        fun givenClearCommitFailed_whenTheStoreRecovers_thenTheNextReadRemovesTheSession() = runTest {
            subject.store.failWrites = true
            subject.storage.clear()
            subject.store.failWrites = false

            subject.storage.load()

            assertTrue(subject.store.values.isEmpty())
        }

        @Test
        fun givenClearCommitFailed_whenANewSessionIsSaved_thenItIsRead() = runTest {
            subject.store.failWrites = true
            subject.storage.clear()
            subject.store.failWrites = false
            val latest = Session(token = "tok_new", email = "bob@example.com")

            subject.storage.save(latest)

            assertEquals(latest, subject.storage.load())
        }
    }

    class TokenProvider {
        private val storage = Subject().storage

        @Test
        fun givenSavedSession_whenReadingTheToken_thenReturnsItAndNullOnceCleared() = runTest {
            storage.save(session)
            assertEquals("tok_abc123", storage.token())

            storage.clear()
            assertNull(storage.token())
        }
    }

    class Generation {
        private val storage = Subject().storage

        @Test
        fun givenFreshStorage_whenSavingAndClearing_thenGenerationIncreasesEachTime() = runTest {
            val start = storage.generation()
            storage.save(session)
            val afterSave = storage.generation()
            storage.clear()

            assertTrue(afterSave > start)
            assertTrue(storage.generation() > afterSave)
        }

        @Test
        fun givenFailedSave_thenGenerationIsUnchanged() = runTest {
            val subject = Subject().apply { cipher.encryptError = GeneralSecurityException("no key") }
            val start = subject.storage.generation()

            runCatching { subject.storage.save(session) }

            assertEquals(start, subject.storage.generation())
        }

        @Test
        fun givenUnchangedGeneration_whenClearingIfGenerationIs_thenClears() = runTest {
            storage.save(session)

            val cleared = storage.clear(ifGenerationIs = storage.generation())

            assertTrue(cleared)
            assertNull(storage.load())
        }

        @Test
        fun givenSaveSinceGeneration_whenClearingIfGenerationIs_thenKeepsTheSession() = runTest {
            storage.save(session)
            val stale = storage.generation()
            val latest = Session(token = "tok_new", email = "bob@example.com")
            storage.save(latest)

            val cleared = storage.clear(ifGenerationIs = stale)

            assertFalse(cleared)
            assertEquals(latest, storage.load())
        }

        @Test
        fun givenClearSinceGeneration_whenSavingIfGenerationIs_thenSavesNothing() = runTest {
            val stale = storage.generation()
            storage.clear()

            val saved = storage.save(session, ifGenerationIs = stale)

            assertFalse(saved)
            assertNull(storage.load())
        }

        @Test
        fun givenUnchangedGeneration_whenSavingIfGenerationIs_thenSaves() = runTest {
            val saved = storage.save(session, ifGenerationIs = storage.generation())

            assertTrue(saved)
            assertEquals(session, storage.load())
        }
    }

    class States {
        @Test
        fun givenNothingStored_whenReadingStates_thenSignedOut() = runTest {
            assertEquals(SessionState.SignedOut, Subject().storage.states().value)
        }

        @Test
        fun givenStoredSession_whenReadingStates_thenSignedIn() = runTest {
            assertEquals(signedIn, Subject(storedSession).storage.states().value)
        }

        @Test
        fun givenSubscriber_whenSavingThenClearing_thenSeesSignedInThenSignedOut() = runTest {
            val storage = Subject().storage
            val seen = mutableListOf<SessionState>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
                storage.states().filterNotNull().collect { seen += it }
            }

            storage.save(session)
            storage.clear()

            assertEquals(listOf(SessionState.SignedOut, signedIn, SessionState.SignedOut), seen)
        }

        @Test
        fun givenSignedOut_whenClearing_thenEmitsNothingNew() = runTest {
            val storage = Subject().storage
            val seen = mutableListOf<SessionState>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
                storage.states().filterNotNull().collect { seen += it }
            }

            storage.clear()
            storage.save(session)

            assertEquals(listOf(SessionState.SignedOut, signedIn), seen)
        }

        @Test
        fun givenSignedIn_whenSavingTheSameUserAgain_thenEmitsNothingNew() = runTest {
            val storage = Subject(storedSession).storage
            val seen = mutableListOf<SessionState>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
                storage.states().filterNotNull().collect { seen += it }
            }

            storage.save(session.copy(token = "tok_rotated"))

            assertEquals(listOf<SessionState>(signedIn), seen)
        }

        @Test
        fun givenFailedSave_thenTheStateIsUnchanged() = runTest {
            val subject = Subject()
            val states = subject.storage.states()
            subject.store.failWrites = true

            runCatching { subject.storage.save(session) }

            assertEquals(SessionState.SignedOut, states.value)
        }
    }
}
