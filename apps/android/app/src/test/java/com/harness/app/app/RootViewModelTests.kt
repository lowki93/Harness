package com.harness.app.app

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Profile
import com.harness.app.core.model.ProfileStreamEvent
import com.harness.app.core.model.Session
import com.harness.app.core.repository.DefaultUserRepository
import com.harness.app.mock.services.network.AvatarUploadServiceMock
import com.harness.app.mock.services.network.EventNetworkServiceMock
import com.harness.app.mock.services.network.UserNetworkServiceMock
import com.harness.app.mock.services.storage.SessionStorageMock
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.User
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.NotificationRepositoryMock
import com.harness.app.mock.repository.UserRepositoryMock
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val signedIn = SessionState.SignedIn(User("ada@example.com"))

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(Enclosed::class)
class RootViewModelTests {

    /** One connection while signed in and the activity is started; cancelled otherwise (D25). */
    class ProfileStream {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenSignedInAndNotStarted_whenCreated_thenNoConnection() = runTest {
            val repository = UserRepositoryMock(signedIn)

            RootViewModel(repository, NotificationRepositoryMock())

            assertEquals(0, repository.followCount)
        }

        @Test
        fun givenSignedIn_whenTheActivityStarts_thenConnectsOnce() = runTest {
            val repository = UserRepositoryMock(signedIn)
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())

            viewModel.setForeground(true)

            assertEquals(1, repository.followCount)
        }

        @Test
        fun givenConnected_whenStartedAgain_thenStillOneConnection() = runTest {
            val repository = UserRepositoryMock(signedIn)
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())

            viewModel.setForeground(true)
            viewModel.setForeground(true)

            assertEquals(1, repository.followCount)
        }

        @Test
        fun givenSignedOutAndStarted_whenCreated_thenNoConnection() = runTest {
            val repository = UserRepositoryMock(SessionState.SignedOut)
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())

            viewModel.setForeground(true)

            assertEquals(0, repository.followCount)
        }

        @Test
        fun givenStartedAndSignedOut_whenLoggingIn_thenConnects() = runTest {
            val repository = UserRepositoryMock(SessionState.SignedOut)
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())
            viewModel.setForeground(true)

            repository.states.value = signedIn

            assertEquals(1, repository.followCount)
        }

        @Test
        fun givenStateNotLoadedYet_whenTheActivityStarts_thenConnectsOnceTheSessionIsSignedIn() = runTest {
            val repository = UserRepositoryMock(initial = null)
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())
            viewModel.setForeground(true)

            repository.states.value = signedIn

            assertEquals(1, repository.followCount)
        }

        @Test
        fun givenANotificationsSignalOnTheStream_thenItIsForwardedToTheNotificationRepository() = runTest {
            val repository = UserRepositoryMock(signedIn)
            val notifications = NotificationRepositoryMock()
            repository.followHandler = { onNotificationsChanged ->
                onNotificationsChanged()
                awaitCancellation()
            }
            val viewModel = RootViewModel(repository, notifications)

            viewModel.setForeground(true)

            assertEquals(listOf<NotificationRepositoryMock.Call>(NotificationRepositoryMock.Call.NotifyChanged), notifications.calls)
        }

        @Test
        fun givenConnected_whenTheActivityStops_thenTheStreamIsCancelled() = runTest {
            val repository = UserRepositoryMock(signedIn)
            var cancelled = false
            repository.followHandler = {
                try {
                    awaitCancellation()
                } finally {
                    cancelled = true
                }
            }
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())
            viewModel.setForeground(true)

            viewModel.setForeground(false)

            assertTrue(cancelled)
        }

        @Test
        fun givenConnected_whenSigningOut_thenTheStreamIsCancelled() = runTest {
            val repository = UserRepositoryMock(signedIn)
            var cancelled = false
            repository.followHandler = {
                try {
                    awaitCancellation()
                } finally {
                    cancelled = true
                }
            }
            RootViewModel(repository, NotificationRepositoryMock()).setForeground(true)

            repository.states.value = SessionState.SignedOut

            assertTrue(cancelled)
        }

        @Test
        fun givenStoppedThenStartedAgain_whenTheActivityReturns_thenConnectsAgain() = runTest {
            val repository = UserRepositoryMock(signedIn)
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())
            viewModel.setForeground(true)
            viewModel.setForeground(false)

            viewModel.setForeground(true)

            assertEquals(2, repository.followCount)
        }

        @Test
        fun givenStopped_whenTheSessionStaysSignedIn_thenNothingReconnectsInTheBackground() = runTest {
            val repository = UserRepositoryMock(signedIn)
            repository.followHandler = { throw AuthError.Transport }
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())
            viewModel.setForeground(true)
            viewModel.setForeground(false)

            advanceTimeBy(120_000)
            runCurrent()

            assertEquals(1, repository.followCount)
        }
    }

    /** Reconnects with a delay doubling from 1 s to 30 s, jittered (D25). */
    class Reconnect {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        private val repository = UserRepositoryMock(signedIn)
        private val attemptTimes = mutableListOf<Long>()

        private fun TestScope.record(outcomes: List<() -> Unit> = emptyList()) {
            var attempt = 0
            repository.followHandler = {
                attemptTimes += currentTime
                outcomes.getOrNull(attempt++)?.invoke() ?: throw AuthError.Transport
            }
        }

        @Test
        fun givenFailingConnections_whenReconnecting_thenDelaysDoubleFromOneToThirtySeconds() = runTest {
            record()
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it })
            viewModel.setForeground(true)

            advanceTimeBy(200_000)
            runCurrent()
            viewModel.setForeground(false)

            assertEquals(listOf(0L, 1_000L, 3_000L, 7_000L, 15_000L, 31_000L, 61_000L, 91_000L), attemptTimes.take(8))
        }

        @Test
        fun givenJitter_whenReconnecting_thenItIsAddedToEachDelayAndTheDelayNeverExceedsThirtySeconds() = runTest {
            record()
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it + 100 })
            viewModel.setForeground(true)

            advanceTimeBy(200_000)
            runCurrent()
            viewModel.setForeground(false)

            val delays = attemptTimes.zipWithNext { a, b -> b - a }
            assertEquals(listOf(1_100L, 2_100L, 4_100L, 8_100L, 16_100L, 30_000L, 30_000L), delays.take(7))
        }

        @Test
        fun givenTheServerClosedTheStream_whenReconnecting_thenWaitsOneSecondAndTheBackoffRestarts() = runTest {
            record(listOf({ throw AuthError.Transport }, { throw AuthError.Transport }, { Unit }))
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it })
            viewModel.setForeground(true)

            advanceTimeBy(20_000)
            runCurrent()
            viewModel.setForeground(false)

            val delays = attemptTimes.zipWithNext { a, b -> b - a }
            assertEquals(listOf(1_000L, 2_000L, 1_000L, 2_000L), delays.take(4))
        }

        @Test
        fun givenARejectedSession_whenTheStreamFails_thenItDoesNotReconnect() = runTest {
            record(listOf({ throw AuthError.SessionExpired }))
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it })
            viewModel.setForeground(true)

            advanceTimeBy(120_000)
            runCurrent()
            viewModel.setForeground(false)

            assertEquals(1, attemptTimes.size)
        }

        @Test
        fun givenASignedOutAnswer_whenTheStreamFails_thenItDoesNotReconnect() = runTest {
            record(listOf({ throw AuthError.SignedOut }))
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it })
            viewModel.setForeground(true)

            advanceTimeBy(120_000)
            runCurrent()
            viewModel.setForeground(false)

            assertEquals(1, attemptTimes.size)
        }

        @Test
        fun givenAnUnexpectedFailure_whenTheStreamFails_thenItReconnectsLikeAnyOther() = runTest {
            record(listOf({ throw IllegalStateException("boom") }))
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it })
            viewModel.setForeground(true)

            advanceTimeBy(1_000)
            runCurrent()
            viewModel.setForeground(false)

            assertEquals(2, attemptTimes.size)
        }

        @Test
        fun givenTheActivityStopsWhileWaitingToReconnect_whenTheDelayEnds_thenNothingConnects() = runTest {
            record()
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it })
            viewModel.setForeground(true)

            viewModel.setForeground(false)
            advanceTimeBy(5_000)
            runCurrent()
            viewModel.setForeground(false)

            assertEquals(1, attemptTimes.size)
        }

        @Test
        fun givenTheDefaultJitter_whenReconnecting_thenTheFirstDelayIsBetweenOneAndThirtySeconds() = runTest {
            record()
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())
            viewModel.setForeground(true)

            advanceTimeBy(30_000)
            runCurrent()
            viewModel.setForeground(false)

            assertTrue(attemptTimes.size >= 2)
            assertTrue(attemptTimes[1] in 1_000L..30_000L)
        }
    }

    /** With the real repository: each reconnect's first event refreshes the store (AC9). */
    class StoreRefresh {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAStreamThatDropsAfterEachEvent_whenReconnecting_thenTheStoreHoldsTheLatestFirstEvent() = runTest {
            val storage = SessionStorageMock(Session("tok_abc123", "ada@example.com"))
            var connection = 0
            val events = EventNetworkServiceMock().apply {
                eventsFlow = flow {
                    connection++
                    emit(ProfileStreamEvent.Profile(Profile("ada@example.com", username = "v$connection")))
                    throw AuthError.Transport
                }
            }
            val repository = DefaultUserRepository(UserNetworkServiceMock(), events, storage, AvatarUploadServiceMock())
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it })
            viewModel.setForeground(true)
            assertEquals("v1", storage.profileStates().value?.username)

            advanceTimeBy(1_000)
            runCurrent()
            viewModel.setForeground(false)

            assertEquals("v2", storage.profileStates().value?.username)
        }

        @Test
        fun givenARejectedSession_whenTheStreamStarts_thenTheSessionIsClearedAndTheStoreEmpty() = runTest {
            val storage = SessionStorageMock(Session("tok_abc123", "ada@example.com"))
            val events = EventNetworkServiceMock().apply { eventsFlow = flow { throw AuthError.SessionExpired } }
            val repository = DefaultUserRepository(UserNetworkServiceMock(), events, storage, AvatarUploadServiceMock())
            val viewModel = RootViewModel(repository, NotificationRepositoryMock(), jitter = { it })

            viewModel.setForeground(true)

            assertNull(storage.session)
            assertEquals(SessionState.SignedOut, viewModel.state.value)
            assertNull(storage.profileStates().value)
        }
    }

    class State {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenStateNotLoaded_whenCreated_thenHasNoState() = runTest {
            val viewModel = RootViewModel(UserRepositoryMock(initial = null), NotificationRepositoryMock())

            assertNull(viewModel.state.value)
        }

        @Test
        fun givenSignedOut_whenCreated_thenStateIsSignedOutAndNothingIsRefreshed() = runTest {
            val repository = UserRepositoryMock(SessionState.SignedOut)

            val viewModel = RootViewModel(repository, NotificationRepositoryMock())

            assertEquals(SessionState.SignedOut, viewModel.state.value)
            assertEquals(0, repository.refreshCount)
        }

        @Test
        fun givenSignedOut_whenLoggingIn_thenStateFollowsAndNothingIsRefreshed() = runTest {
            val repository = UserRepositoryMock(SessionState.SignedOut)
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())

            repository.states.value = signedIn

            assertEquals(signedIn, viewModel.state.value)
            assertEquals(0, repository.refreshCount)
        }
    }

    class LaunchRefresh {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenRestoredSession_whenCreated_thenRefreshesItOnce() = runTest {
            val repository = UserRepositoryMock(signedIn)

            val viewModel = RootViewModel(repository, NotificationRepositoryMock())

            assertEquals(signedIn, viewModel.state.value)
            assertEquals(1, repository.refreshCount)
        }

        @Test
        fun givenStateLoadedLater_whenItIsSignedIn_thenRefreshesItOnce() = runTest {
            val repository = UserRepositoryMock(initial = null)
            RootViewModel(repository, NotificationRepositoryMock())

            repository.states.value = signedIn

            assertEquals(1, repository.refreshCount)
        }

        @Test
        fun givenRestoredSession_whenLoggingOutAndInAgain_thenRefreshesOnlyAtLaunch() = runTest {
            val repository = UserRepositoryMock(signedIn)
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())

            repository.states.value = SessionState.SignedOut
            repository.states.value = SessionState.SignedIn(User("bob@example.com"))

            assertEquals(SessionState.SignedIn(User("bob@example.com")), viewModel.state.value)
            assertEquals(1, repository.refreshCount)
        }

        @Test
        fun givenEarlierActivityInThisProcess_whenANewOneStartsSignedIn_thenNothingMoreIsRefreshed() = runTest {
            val repository = UserRepositoryMock(signedIn)
            RootViewModel(repository, NotificationRepositoryMock())

            RootViewModel(repository, NotificationRepositoryMock())

            assertEquals(1, repository.refreshCount)
        }

        @Test
        fun givenLaunchSignedOutThenLoggedIn_whenANewActivityStarts_thenNothingIsRefreshed() = runTest {
            val repository = UserRepositoryMock(SessionState.SignedOut)
            RootViewModel(repository, NotificationRepositoryMock())
            repository.states.value = signedIn

            RootViewModel(repository, NotificationRepositoryMock())

            assertEquals(0, repository.refreshCount)
        }
    }

    /** A failed launch refresh needs no handling: the state keeps following the repository. */
    class RefreshFailure {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenRefreshFailsWithTransport_whenSignedOutLater_thenFollowsTheState() = runTest {
            assertFollowsTheStateAfterRefreshFails(AuthError.Transport)
        }

        @Test
        fun givenRefreshFailsUnexpectedly_whenSignedOutLater_thenFollowsTheState() = runTest {
            assertFollowsTheStateAfterRefreshFails(AuthError.Unexpected)
        }

        @Test
        fun givenRefreshFailsWithSessionExpired_whenSignedOutLater_thenFollowsTheState() = runTest {
            assertFollowsTheStateAfterRefreshFails(AuthError.SessionExpired)
        }

        private fun assertFollowsTheStateAfterRefreshFails(error: AuthError) {
            val repository = UserRepositoryMock(signedIn, refreshResult = Result.failure(error))
            val viewModel = RootViewModel(repository, NotificationRepositoryMock())

            repository.states.value = SessionState.SignedOut

            assertEquals(SessionState.SignedOut, viewModel.state.value)
        }
    }
}
