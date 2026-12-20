package com.harness.app.screens.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Link
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthLink
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Email
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.repository.AuthRepository
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class LogInUiState(
    val email: String = "",
    val password: String = "",
    /** Server or session failure, shown in the banner. */
    val error: AuthError? = null,
    /** Why the session ended when it is not a failure, shown in the banner (D12). */
    val notice: SignOutReason? = null,
    /** A code link matched no pending flow here: open it where the code was asked for, or type the code (D9). */
    val showsLinkNotice: Boolean = false,
    /** Shown under the email field once it was edited and left empty (or after a submit). */
    val emailError: CredentialsError? = null,
    /** Shown under the password field once it was edited and left empty (or after a submit). */
    val passwordError: CredentialsError? = null,
    val isSending: Boolean = false,
    internal val isEmailEdited: Boolean = false,
    internal val isPasswordEdited: Boolean = false,
) {
    /** The only rule on Log in: something was typed; the sign-up rules must not leak here (D32, D51). */
    private val missingEmail: CredentialsError? get() = if (email.isBlank()) CredentialsError.MissingEmail else null
    private val missingPassword: CredentialsError? get() = if (password.isEmpty()) CredentialsError.MissingPassword else null

    val canSubmit: Boolean get() = !isSending && missingEmail == null && missingPassword == null

    /** A shown error goes away as soon as the value is valid; an invalid change never adds one. */
    internal fun withEmail(email: String): LogInUiState {
        val next = copy(email = email, isEmailEdited = true)
        return if (next.missingEmail == null) next.copy(emailError = null) else next
    }

    internal fun withPassword(password: String): LogInUiState {
        val next = copy(password = password, isPasswordEdited = true)
        return if (next.missingPassword == null) next.copy(passwordError = null) else next
    }

    internal fun blurred(field: LogInViewModel.Field): LogInUiState = when (field) {
        LogInViewModel.Field.Email -> if (isEmailEdited) copy(emailError = missingEmail) else this
        LogInViewModel.Field.Password -> if (isPasswordEdited) copy(passwordError = missingPassword) else this
    }

    internal fun withAllErrors(): LogInUiState = copy(
        emailError = missingEmail,
        passwordError = missingPassword,
        isEmailEdited = true,
        isPasswordEdited = true,
    )

    /** Never prints the typed password. */
    override fun toString(): String =
        "LogInUiState(email=$email, password=redacted, error=$error, notice=$notice, showsLinkNotice=$showsLinkNotice, emailError=$emailError, " +
            "passwordError=$passwordError, isSending=$isSending)"
}

internal class LogInViewModel(
    private val authRepository: AuthRepository,
    private val userRepository: UserRepository,
    private val navigator: Navigator<AuthRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(LogInUiState())
    val state: StateFlow<LogInUiState> = mutableState.asStateFlow()

    init {
        // Shows why the session ended, once, when the screen first appears (D58).
        viewModelScope.launch {
            when (userRepository.consumeSignOutReason()) {
                SignOutReason.SessionExpired -> mutableState.update { it.copy(error = AuthError.SessionExpired) }
                SignOutReason.UserDeleted -> mutableState.update { it.copy(notice = SignOutReason.UserDeleted) }
                // Left by the auth repository, read below.
                SignOutReason.PasswordReset, SignOutReason.SecondFactorExpired, null -> Unit
            }
        }
        // A reset that opened no session, or an ended second-factor step, sends the User back here with a notice, once (AC9, AC10, AC16).
        viewModelScope.launch {
            authRepository.logInNotice.filterNotNull().collect { reason ->
                mutableState.update { it.copy(notice = reason, showsLinkNotice = false) }
                authRepository.consumeLogInNotice()
            }
        }
        // Each link, of this flow or the other, is read once: a cold start finds the one the repository kept (D28, D30, D31).
        viewModelScope.launch {
            merge(
                authRepository.links.arrivals.map { Link.Auth(it) },
                userRepository.links.arrivals.map { Link.App(it) },
            ).collect(::onLink)
        }
    }

    /**
     * A link of a pending flow whose code screen is shown goes to that screen; with no code screen shown it pushes the
     * flow's code screen, which reads the kept code (D30). Any other link leaves a shown code screen and its flow alone
     * and shows the notice there; with no code screen shown it goes back to the root with the notice (D31, AC4, AC5).
     * A malformed link of the flow whose code screen is shown changes nothing (AC7).
     */
    private fun onLink(link: Link) {
        val handoff = (link as? Link.Auth)?.link as? AuthLink.SecondFactorHandoff
        if (handoff != null) {
            onHandoff(handoff)
            return
        }
        val shown = navigator.current?.takeIf { it == AuthRoute.CheckEmail || it == AuthRoute.ResetPassword }
        val auth = (link as? Link.Auth)?.link
        val route = when (auth) {
            is AuthLink.VerifyEmail -> AuthRoute.CheckEmail.takeIf { authRepository.pendingVerification != null }
            is AuthLink.ResetPassword -> AuthRoute.ResetPassword.takeIf { authRepository.pendingPasswordReset != null }
            else -> null
        }
        when {
            auth is AuthLink.Malformed && shown != null && shown == auth.route -> Unit
            auth != null && route != null && (shown == null || shown == route) -> {
                authRepository.links.keep(auth)
                if (shown == null) {
                    navigator.popToRoot()
                    navigator.push(route)
                }
            }
            shown != null -> authRepository.links.showNotice()
            else -> {
                navigator.popToRoot()
                mutableState.update { it.copy(showsLinkNotice = true) }
            }
        }
    }

    /**
     * The passkey page handed the browser back (D26): the second-factor screen exchanges the code it finds kept. With no pending step the link
     * is ignored, with no notice and nothing kept, so a stray `harness://second-factor` link changes nothing.
     */
    private fun onHandoff(link: AuthLink.SecondFactorHandoff) {
        if (!authRepository.hasPendingSecondFactor) return
        authRepository.links.keep(link)
        if (navigator.current != AuthRoute.SecondFactor) navigator.push(AuthRoute.SecondFactor)
    }

    private val AuthLink.Malformed.route: AuthRoute?
        get() = when (flow) {
            AuthLink.Malformed.Flow.VerifyEmail -> AuthRoute.CheckEmail
            AuthLink.Malformed.Flow.ResetPassword -> AuthRoute.ResetPassword
            null -> null
        }

    fun onEmailChange(email: String) = mutableState.update { it.withEmail(email) }

    fun onPasswordChange(password: String) = mutableState.update { it.withPassword(password) }

    /** Called when [field] goes from focused to unfocused. */
    fun onFieldBlur(field: Field) = mutableState.update { it.blurred(field) }

    enum class Field { Email, Password }

    fun submit() {
        val current = mutableState.value
        if (current.isSending) return
        // Keyboard submit on an invalid form shows every missing field's error and sends nothing (D7).
        if (!current.canSubmit) {
            mutableState.update { it.withAllErrors().copy(error = null, notice = null, showsLinkNotice = false) }
            return
        }
        // No account can have a malformed email, so answer like the API would, without a request.
        val email = Email.parse(current.email)
        if (email == null) {
            mutableState.update { it.copy(error = AuthError.InvalidCredentials) }
            return
        }
        mutableState.update { it.copy(error = null, notice = null, showsLinkNotice = false, isSending = true) }
        viewModelScope.launch {
            try {
                // A saved session changes the session state, which swaps the root (D59): no navigation then.
                when (authRepository.logIn(email, current.password)) {
                    AuthOutcome.SignedIn -> Unit
                    is AuthOutcome.VerificationRequired -> navigator.push(AuthRoute.CheckEmail)
                    AuthOutcome.SecondFactorRequired -> navigator.push(AuthRoute.SecondFactor)
                    // Only a password reset answers this.
                    AuthOutcome.PasswordChanged -> Unit
                }
            } catch (error: AuthError) {
                mutableState.update { it.copy(error = error) }
            } finally {
                mutableState.update { it.copy(isSending = false) }
            }
        }
    }

    fun showSignUp() = navigator.push(AuthRoute.SignUp)

    /** Hands the typed email to the next screen through the repository: routes carry no data (D9, D20). */
    fun showForgotPassword() {
        authRepository.suggestResetEmail(mutableState.value.email)
        navigator.push(AuthRoute.ForgotPassword)
    }
}
