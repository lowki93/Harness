package com.harness.app.screens.login

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import com.harness.app.R
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.CredentialsError
import com.harness.app.design.components.feedback.FieldError
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.content.AuthFooter
import com.harness.app.design.components.field.EmailField
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.field.PasswordField
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.focus.harnessFocusRing
import com.harness.app.design.tokens.Size

@Composable
internal fun LogInScreen(viewModel: LogInViewModel) {
    val state by viewModel.state.collectAsState()
    var isPasswordRevealed by rememberSaveable { mutableStateOf(false) }
    val passwordFocus = remember { FocusRequester() }

    FormColumn(modifier = Modifier.fillMaxSize()) {
        BrandHeader()
        ScreenTitle(stringResource(R.string.auth_log_in))
        EmailField(
            value = state.email,
            onValueChange = viewModel::onEmailChange,
            onNext = { passwordFocus.requestFocus() },
            isError = state.emailError != null,
            supportingText = fieldError(state.emailError),
            onBlur = { viewModel.onFieldBlur(LogInViewModel.Field.Email) },
            modifier = Modifier.fillMaxWidth(),
        )
        PasswordField(
            value = state.password,
            onValueChange = viewModel::onPasswordChange,
            label = stringResource(R.string.auth_password),
            isRevealed = isPasswordRevealed,
            onRevealChange = { isPasswordRevealed = it },
            contentType = ContentType.Password,
            imeAction = ImeAction.Done,
            onImeAction = viewModel::submit,
            isError = state.passwordError != null,
            supportingText = fieldError(state.passwordError),
            onBlur = { viewModel.onFieldBlur(LogInViewModel.Field.Password) },
            modifier = Modifier.fillMaxWidth().focusRequester(passwordFocus),
        )
        val forgotInteraction = remember { MutableInteractionSource() }
        TextButton(
            onClick = viewModel::showForgotPassword,
            interactionSource = forgotInteraction,
            modifier = Modifier.defaultMinSize(minHeight = Size.Xl).harnessFocusRing(forgotInteraction),
        ) { Text(stringResource(R.string.auth_forgot_password)) }
        state.notice?.let {
            ErrorBanner(stringResource(noticeText(it)), Modifier.fillMaxWidth())
        }
        if (state.showsLinkNotice) {
            ErrorBanner(stringResource(R.string.auth_notice_code_link), Modifier.fillMaxWidth())
        }
        state.error?.let {
            ErrorBanner(
                stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.LogIn)),
                Modifier.fillMaxWidth(),
            )
        }
        HarnessButton(
            text = stringResource(R.string.auth_log_in),
            loading = state.isSending,
            enabled = state.canSubmit,
            onClick = viewModel::submit,
            modifier = Modifier.fillMaxWidth(),
        )
        AuthFooter(
            prompt = stringResource(R.string.auth_no_account_yet),
            action = stringResource(R.string.auth_sign_up),
            onClick = viewModel::showSignUp,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** The field's error under it, announced by TalkBack; `null` hides the line. */
private fun fieldError(error: CredentialsError?): (@Composable () -> Unit)? =
    error?.let { { FieldError(stringResource(AuthErrorFormatter.message(it))) } }

/** The message of a notice shown on Log in; the two session-ending reasons never come as a notice. */
private fun noticeText(reason: SignOutReason): Int = when (reason) {
    SignOutReason.PasswordReset -> R.string.auth_notice_password_reset
    SignOutReason.SecondFactorExpired -> R.string.auth_notice_second_factor_expired
    SignOutReason.UserDeleted, SignOutReason.SessionExpired -> R.string.auth_notice_account_deleted
}
