package com.harness.app.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

/** A view model that records when its store clears it. */
private class ProbeViewModel : ViewModel() {
    var isCleared = false
        private set

    init {
        addCloseable { isCleared = true }
    }
}

private inline fun <reified T : ViewModel> ViewModelStore.provide(crossinline make: () -> T): T =
    ViewModelProvider(this, object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <VM : ViewModel> create(modelClass: Class<VM>): VM = make() as VM
    })[T::class.java]

private fun ViewModelStore.probe(): ProbeViewModel = provide { ProbeViewModel() }

@RunWith(Enclosed::class)
class ScopedViewModelStoresTests {

    class Store {
        private val stores = ScopedViewModelStores()

        @Test
        fun givenAStore_whenAskingForTheSameKey_thenReturnsTheSameStoreAndKeepsItsViewModels() {
            val first = stores.store("auth")
            val viewModel = first.probe()

            assertSame(first, stores.store("auth"))
            assertSame(viewModel, stores.store("auth").probe())
        }

        @Test
        fun givenAStoreForAnotherFlow_whenAskingForANewKey_thenClearsTheOtherStore() {
            val viewModel = stores.store("auth").probe()

            stores.store("app:ada@example.com")

            assertTrue(viewModel.isCleared)
        }

        @Test
        fun givenAFlowSwapThatWasNeverDisposed_whenTheFirstFlowComesBack_thenItGetsAFreshStore() {
            val first = stores.store("auth")
            val viewModel = first.probe()
            stores.store("app:ada@example.com")

            val again = stores.store("auth")

            assertNotSame(first, again)
            assertNotSame(viewModel, again.probe())
        }
    }

    class Clear {
        private val activityStore = ViewModelStore()
        private val stores = activityStore.provide { ScopedViewModelStores() }

        @Test
        fun givenAStore_whenClearingItsKey_thenItsViewModelsAreClearedAndTheNextStoreIsFresh() {
            val first = stores.store("auth")
            val viewModel = first.probe()

            stores.clear("auth")

            assertTrue(viewModel.isCleared)
            assertNotSame(first, stores.store("auth"))
        }

        @Test
        fun givenAStore_whenTheHolderIsCleared_thenItsViewModelsAreCleared() {
            val viewModel = stores.store("auth").probe()

            activityStore.clear()

            assertTrue(viewModel.isCleared)
        }
    }
}
