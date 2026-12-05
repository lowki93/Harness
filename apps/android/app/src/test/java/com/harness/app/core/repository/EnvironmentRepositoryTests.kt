package com.harness.app.core.repository

import com.harness.app.core.model.ApiEnvironment
import com.harness.app.core.model.Session
import com.harness.app.core.services.storage.EnvironmentStore
import com.harness.app.mock.services.storage.KeyValueStoreFake
import com.harness.app.mock.services.storage.SessionStorageMock
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class EnvironmentRepositoryTests {

    class Select {
        private val storage = SessionStorageMock(Session(token = "tok_abc123", email = "ada@example.com"))
        private val store = EnvironmentStore(KeyValueStoreFake(), isDebug = true, dispatcher = Dispatchers.Unconfined)
        private val repository = DefaultEnvironmentRepository(store, storage)

        @Test
        fun givenStagingActive_whenSelectingDev_thenDevIsActiveAndSessionIsCleared() = runTest {
            repository.select(ApiEnvironment.Dev)

            assertEquals(ApiEnvironment.Dev, repository.active.value)
            assertNull(storage.session)
        }

        @Test
        fun givenStagingActive_whenSelectingDev_thenSessionIsClearedBeforeTheEnvironmentSwitches() = runTest {
            var activeAtClear: ApiEnvironment? = null
            storage.onClear = { activeAtClear = repository.active.value }

            repository.select(ApiEnvironment.Dev)

            assertEquals(ApiEnvironment.Staging, activeAtClear)
        }

        @Test
        fun givenClearFails_whenSelectingDev_thenOldEnvironmentStaysAndNothingIsStored() = runTest {
            val values = KeyValueStoreFake()
            val failing = DefaultEnvironmentRepository(EnvironmentStore(values, true, Dispatchers.Unconfined), storage)
            storage.clearError = IOException("commit failed")

            runCatching { failing.select(ApiEnvironment.Dev) }

            assertEquals(ApiEnvironment.Staging, failing.active.value)
            assertEquals(emptyMap<String, String>(), values.values)
        }

        @Test
        fun givenStagingActive_whenSelectingStaging_thenNothingChangesAndSessionIsKept() = runTest {
            repository.select(ApiEnvironment.Staging)

            assertEquals(ApiEnvironment.Staging, repository.active.value)
            assertEquals(0, storage.clearCount)
        }
    }

    class Release {
        private val storage = SessionStorageMock(Session(token = "tok_abc123", email = "ada@example.com"))
        private val store = EnvironmentStore(KeyValueStoreFake(), isDebug = false, dispatcher = Dispatchers.Unconfined)
        private val repository = DefaultEnvironmentRepository(store, storage)

        @Test
        fun givenRelease_whenCheckingPicker_thenItIsNotAvailable() {
            assertEquals(false, repository.isPickerAvailable)
        }

        @Test
        fun givenRelease_whenSelectingDev_thenNothingChangesAndSessionIsKept() = runTest {
            repository.select(ApiEnvironment.Dev)

            assertEquals(ApiEnvironment.Staging, repository.active.value)
            assertEquals(0, storage.clearCount)
        }
    }
}
