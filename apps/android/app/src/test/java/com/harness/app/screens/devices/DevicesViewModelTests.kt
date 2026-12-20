package com.harness.app.screens.devices

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Device
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.SessionRepositoryMock
import com.harness.app.mock.repository.SessionRepositoryMock.Call
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val current = Device("ses_current", "Harness-Android", Instant.parse("2026-11-28T09:30:00Z"), Instant.parse("2026-12-06T08:00:00Z"), true)
private val chrome = Device("ses_chrome", "Chrome on macOS", Instant.parse("2026-12-02T10:00:00Z"), Instant.parse("2026-12-05T11:30:00Z"), false)
private val unknown = Device("ses_unknown", null, Instant.parse("2026-11-12T10:00:00Z"), Instant.parse("2026-11-14T10:00:00Z"), false)

@RunWith(Enclosed::class)
class DevicesViewModelTests {

    class Loading {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenTheCallInFlight_thenIsLoadingWithNoDevices() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current)).apply { gate = CompletableDeferred() }

            val viewModel = DevicesViewModel(repository, navigator)

            assertTrue(viewModel.state.value.isLoading)
            assertTrue(viewModel.state.value.devices.isEmpty())
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenDevices_whenShown_thenListsThemInOrderAndStopsLoading() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome, unknown))

            val viewModel = DevicesViewModel(repository, navigator)

            assertEquals(listOf(current, chrome, unknown), viewModel.state.value.devices)
            assertFalse(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenOnlyThisDevice_thenThereAreNoOtherDevices() = runTest {
            val viewModel = DevicesViewModel(SessionRepositoryMock(devices = listOf(current)), navigator)

            assertFalse(viewModel.state.value.hasOtherDevices)
        }

        @Test
        fun givenAnotherDevice_thenThereAreOtherDevices() = runTest {
            val viewModel = DevicesViewModel(SessionRepositoryMock(devices = listOf(current, chrome)), navigator)

            assertTrue(viewModel.state.value.hasOtherDevices)
        }

        @Test
        fun givenAFailure_whenLoading_thenShowsTheErrorAndStopsLoading() = runTest {
            for (failure in listOf(AuthError.Transport, AuthError.Unexpected)) {
                val viewModel = DevicesViewModel(SessionRepositoryMock(actionError = failure), navigator)

                assertEquals("$failure", failure, viewModel.state.value.error)
                assertFalse("$failure", viewModel.state.value.isLoading)
            }
        }

        @Test
        fun givenTheSessionEnded_whenLoading_thenShowsNoBannerBecauseTheRootSwaps() = runTest {
            for (failure in listOf(AuthError.SessionExpired, AuthError.SignedOut)) {
                val viewModel = DevicesViewModel(SessionRepositoryMock(actionError = failure), navigator)

                assertNull("$failure", viewModel.state.value.error)
            }
        }
    }

    class LogOutOneDevice {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenAnOtherDevice_whenLoggingItOut_thenSendsItAndReloadsTheList() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome, unknown))
            val viewModel = DevicesViewModel(repository, navigator)
            repository.devices = listOf(current, unknown)

            viewModel.logOut("ses_chrome")

            assertEquals(listOf<Call>(Call.Devices, Call.LogOutDevice("ses_chrome"), Call.Devices), repository.calls)
            assertEquals(listOf(current, unknown), viewModel.state.value.devices)
            assertFalse(viewModel.state.value.isBusy)
            assertFalse(viewModel.state.value.didLogOutOthers)
            assertEquals(LoggedOutDevice("Chrome on macOS"), viewModel.state.value.loggedOutDevice)
        }

        @Test
        fun givenADeviceWithoutLabel_whenLoggingItOut_thenAnnouncesItWithANullLabel() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, unknown))
            val viewModel = DevicesViewModel(repository, navigator)
            repository.devices = listOf(current)

            viewModel.logOut("ses_unknown")

            assertEquals(LoggedOutDevice(null), viewModel.state.value.loggedOutDevice)
        }

        @Test
        fun givenAStatusShown_whenLoggingOutAgainAndItFails_thenTheStatusClears() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome, unknown))
            val viewModel = DevicesViewModel(repository, navigator)
            viewModel.logOut("ses_chrome")
            repository.actionError = AuthError.Transport

            viewModel.logOut("ses_unknown")

            assertNull(viewModel.state.value.loggedOutDevice)
        }

        @Test
        fun givenAFailure_whenLoggingOut_thenShowsTheErrorAndKeepsTheList() = runTest {
            for (failure in listOf(AuthError.Transport, AuthError.Unexpected, AuthError.TooManyAttempts)) {
                val repository = SessionRepositoryMock(devices = listOf(current, chrome))
                val viewModel = DevicesViewModel(repository, navigator)
                repository.actionError = failure

                viewModel.logOut("ses_chrome")

                assertEquals("$failure", failure, viewModel.state.value.error)
                assertEquals("$failure", listOf(current, chrome), viewModel.state.value.devices)
                assertNull("$failure", viewModel.state.value.loggedOutDevice)
                assertFalse("$failure", viewModel.state.value.isBusy)
            }
        }

        @Test
        fun givenTheSessionEnded_whenLoggingOut_thenShowsNoBanner() = runTest {
            for (failure in listOf(AuthError.SessionExpired, AuthError.SignedOut)) {
                val repository = SessionRepositoryMock(devices = listOf(current, chrome))
                val viewModel = DevicesViewModel(repository, navigator)
                repository.actionError = failure

                viewModel.logOut("ses_chrome")

                assertNull("$failure", viewModel.state.value.error)
            }
        }

        @Test
        fun givenABannerShown_whenLoggingOutAgain_thenTheBannerClears() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome))
            val viewModel = DevicesViewModel(repository, navigator)
            repository.actionError = AuthError.Transport
            viewModel.logOut("ses_chrome")
            repository.actionError = null
            repository.gate = CompletableDeferred()

            viewModel.logOut("ses_chrome")

            assertNull(viewModel.state.value.error)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenTheCallInFlight_thenIsBusyAndASecondLogOutDoesNothing() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome))
            val viewModel = DevicesViewModel(repository, navigator)
            repository.gate = CompletableDeferred()

            viewModel.logOut("ses_chrome")
            viewModel.logOut("ses_chrome")

            assertTrue(viewModel.state.value.isBusy)
            assertEquals(1, repository.calls.count { it is Call.LogOutDevice })
            repository.gate!!.complete(Unit)
        }
    }

    class LogOutOtherDevices {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenTheButton_whenRequestingTheLogOut_thenAsksForConfirmationAndSendsNothing() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome))
            val viewModel = DevicesViewModel(repository, navigator)

            viewModel.requestLogOutOthers()

            assertTrue(viewModel.state.value.isConfirmingLogOutOthers)
            assertEquals(listOf<Call>(Call.Devices), repository.calls)
        }

        @Test
        fun givenTheConfirmation_whenCancelling_thenClosesItAndSendsNothing() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome))
            val viewModel = DevicesViewModel(repository, navigator)
            viewModel.requestLogOutOthers()

            viewModel.dismissLogOutOthers()

            assertFalse(viewModel.state.value.isConfirmingLogOutOthers)
            assertEquals(listOf<Call>(Call.Devices), repository.calls)
        }

        @Test
        fun givenTheConfirmation_whenConfirming_thenSendsReloadsAndAnnouncesTheStatus() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome, unknown))
            val viewModel = DevicesViewModel(repository, navigator)
            viewModel.requestLogOutOthers()
            repository.devices = listOf(current)

            viewModel.confirmLogOutOthers()

            assertEquals(listOf<Call>(Call.Devices, Call.LogOutOtherDevices, Call.Devices), repository.calls)
            assertEquals(listOf(current), viewModel.state.value.devices)
            assertFalse(viewModel.state.value.hasOtherDevices)
            assertFalse(viewModel.state.value.isConfirmingLogOutOthers)
            assertTrue(viewModel.state.value.didLogOutOthers)
            assertFalse(viewModel.state.value.isBusy)
        }

        @Test
        fun givenAFailure_whenConfirming_thenShowsTheErrorWithoutStatusAndKeepsTheList() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome))
            val viewModel = DevicesViewModel(repository, navigator)
            viewModel.requestLogOutOthers()
            repository.actionError = AuthError.Transport

            viewModel.confirmLogOutOthers()

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertFalse(viewModel.state.value.didLogOutOthers)
            assertFalse(viewModel.state.value.isConfirmingLogOutOthers)
            assertEquals(listOf(current, chrome), viewModel.state.value.devices)
        }

        @Test
        fun givenTheSessionEnded_whenConfirming_thenShowsNoBannerAndNoStatus() = runTest {
            for (failure in listOf(AuthError.SessionExpired, AuthError.SignedOut)) {
                val repository = SessionRepositoryMock(devices = listOf(current, chrome))
                val viewModel = DevicesViewModel(repository, navigator)
                repository.actionError = failure

                viewModel.confirmLogOutOthers()

                assertNull("$failure", viewModel.state.value.error)
                assertFalse("$failure", viewModel.state.value.didLogOutOthers)
            }
        }

        @Test
        fun givenAStatusShown_whenLoggingOutADeviceOrRetrying_thenTheStatusClears() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome))
            val viewModel = DevicesViewModel(repository, navigator)
            viewModel.confirmLogOutOthers()
            repository.devices = listOf(current, unknown)

            viewModel.logOut("ses_unknown")

            assertFalse(viewModel.state.value.didLogOutOthers)
        }

        @Test
        fun givenADeviceStatusShown_whenLoggingOutOthers_thenTheDeviceStatusClears() = runTest {
            val repository = SessionRepositoryMock(devices = listOf(current, chrome, unknown))
            val viewModel = DevicesViewModel(repository, navigator)
            viewModel.logOut("ses_chrome")

            viewModel.confirmLogOutOthers()

            assertNull(viewModel.state.value.loggedOutDevice)
            assertTrue(viewModel.state.value.didLogOutOthers)
        }
    }

    class Back {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenBack_thenPopsTheScreen() = runTest {
            val navigator = NavigatorMock<AppRoute>()

            DevicesViewModel(SessionRepositoryMock(), navigator).back()

            assertEquals(1, navigator.popCount)
        }
    }
}
