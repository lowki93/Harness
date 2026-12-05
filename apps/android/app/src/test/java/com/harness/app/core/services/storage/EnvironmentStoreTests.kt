package com.harness.app.core.services.storage

import com.harness.app.core.model.ApiEnvironment
import com.harness.app.mock.services.storage.KeyValueStoreFake
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class EnvironmentStoreTests {

    class Debug {
        private val values = KeyValueStoreFake()

        private fun store() = EnvironmentStore(values, isDebug = true, dispatcher = Dispatchers.Unconfined)

        @Test
        fun givenFreshInstall_whenReading_thenStagingIsActive() = runTest {
            val store = store()
            store.load()

            assertEquals(ApiEnvironment.Staging, store.current.value)
        }

        @Test
        fun givenDevStored_whenConstructed_thenNothingIsReadUntilLoaded() = runTest {
            val stored = KeyValueStoreFake(mapOf("environment" to "dev"))
            val store = EnvironmentStore(stored, isDebug = true, dispatcher = Dispatchers.Unconfined)

            assertEquals(ApiEnvironment.Staging, store.current.value)
            store.load()
            assertEquals(ApiEnvironment.Dev, store.current.value)
        }

        @Test
        fun givenLoaded_whenSelectingThenLoadingAgain_thenSelectionIsKept() = runTest {
            val store = store()
            store.load()
            store.select(ApiEnvironment.Dev)

            store.load()

            assertEquals(ApiEnvironment.Dev, store.current.value)
        }

        @Test
        fun givenFreshInstall_whenReadingBeforeLoad_thenStagingIsActive() {
            assertEquals(ApiEnvironment.Staging, store().current.value)
        }

        @Test
        fun givenDevSelected_whenStoreIsRecreated_thenDevIsStillActive() = runTest {
            store().select(ApiEnvironment.Dev)

            val recreated = store()
            recreated.load()

            assertEquals(ApiEnvironment.Dev, recreated.current.value)
        }

        @Test
        fun givenSelection_whenSelecting_thenCurrentFollows() = runTest {
            val store = store()

            store.select(ApiEnvironment.Dev)

            assertEquals(ApiEnvironment.Dev, store.current.value)
        }

        @Test
        fun givenUnknownStoredValue_whenReading_thenStagingIsActive() = runTest {
            val unknown = KeyValueStoreFake(mapOf("environment" to "production"))

            val store = EnvironmentStore(unknown, isDebug = true, dispatcher = Dispatchers.Unconfined)
            store.load()

            assertEquals(ApiEnvironment.Staging, store.current.value)
        }
    }

    class Release {
        @Test
        fun givenStoredDev_whenReading_thenStagingIsActive() = runTest {
            val values = KeyValueStoreFake(mapOf("environment" to "dev"))

            val store = EnvironmentStore(values, isDebug = false, dispatcher = Dispatchers.Unconfined)
            store.load()

            assertEquals(ApiEnvironment.Staging, store.current.value)
        }

        @Test
        fun givenRelease_whenSelectingDev_thenStagingStaysActiveAndNothingIsStored() = runTest {
            val values = KeyValueStoreFake()
            val store = EnvironmentStore(values, isDebug = false, dispatcher = Dispatchers.Unconfined)

            store.select(ApiEnvironment.Dev)

            assertEquals(ApiEnvironment.Staging, store.current.value)
            assertEquals(emptyMap<String, String>(), values.values)
        }
    }
}
