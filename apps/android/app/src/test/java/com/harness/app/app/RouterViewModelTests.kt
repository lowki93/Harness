package com.harness.app.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private enum class TestRoute { Root, Child }

/** Reports when its store clears it. */
private class ScreenViewModel(val closed: BooleanArray = BooleanArray(1)) : ViewModel(AutoCloseable { closed[0] = true })

private fun RouterViewModel<TestRoute>.screenViewModel(entry: RouterViewModel.Entry<TestRoute>): ScreenViewModel =
    ViewModelProvider.create(owner(entry), viewModelFactory { initializer { ScreenViewModel() } })[ScreenViewModel::class]

@RunWith(Enclosed::class)
class RouterViewModelTests {

    class BackStack {
        private val router = RouterViewModel(TestRoute.Root)

        @Test
        fun givenNewRouter_thenShowsOnlyTheRoot() {
            assertEquals(listOf(TestRoute.Root), router.entries.value.map { it.route })
        }

        @Test
        fun whenPushing_thenTheRouteGoesOnTop() {
            router.push(TestRoute.Child)

            assertEquals(listOf(TestRoute.Root, TestRoute.Child), router.entries.value.map { it.route })
        }

        @Test
        fun givenPushedRoute_whenPopping_thenBackToTheRoot() {
            router.push(TestRoute.Child)

            router.pop()

            assertEquals(listOf(TestRoute.Root), router.entries.value.map { it.route })
        }

        @Test
        fun givenOnlyTheRoot_whenPopping_thenKeepsIt() {
            router.pop()

            assertEquals(listOf(TestRoute.Root), router.entries.value.map { it.route })
        }
    }

    class ViewModelStores {
        private val router = RouterViewModel(TestRoute.Root)

        @Test
        fun givenSameEntry_whenAskingTwice_thenReturnsTheSameViewModel() {
            val root = router.entries.value.single()

            assertTrue(router.screenViewModel(root) === router.screenViewModel(root))
        }

        @Test
        fun givenPushedEntry_whenPopped_thenItsViewModelIsClearedAndTheRootsIsKept() {
            val root = router.screenViewModel(router.entries.value.single())
            router.push(TestRoute.Child)
            val child = router.screenViewModel(router.entries.value.last())

            router.pop()

            assertTrue(child.closed[0])
            assertFalse(root.closed[0])
        }

        @Test
        fun givenRouteShownAgain_whenPushedAfterAPop_thenGetsAFreshViewModel() {
            router.push(TestRoute.Child)
            val first = router.screenViewModel(router.entries.value.last())
            router.pop()
            router.push(TestRoute.Child)

            assertFalse(first === router.screenViewModel(router.entries.value.last()))
        }
    }
}
