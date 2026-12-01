package com.harness.app.mock.repository

import com.harness.app.core.model.SessionState
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.User
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** A session state the test drives through [states], a fixed refresh result, and a one-shot sign-out reason. */
internal class UserRepositoryMock(
    initial: SessionState? = SessionState.SignedOut,
    private val refreshResult: Result<User> = Result.success(User("ada@example.com")),
    private var signOutReason: SignOutReason? = null,
) : UserRepository {
    val states = MutableStateFlow(initial)
    var refreshCount = 0
        private set
    private var isLaunchClaimed = false

    override suspend fun sessionStates(): StateFlow<SessionState?> = states

    override suspend fun refreshCurrentUser(): User {
        refreshCount++
        return refreshResult.getOrThrow()
    }

    override suspend fun consumeSignOutReason(): SignOutReason? = signOutReason.also { signOutReason = null }

    /** The real rule: `true` once, like one process. */
    override suspend fun claimLaunchCheck(): Boolean = !isLaunchClaimed.also { isLaunchClaimed = true }
}
