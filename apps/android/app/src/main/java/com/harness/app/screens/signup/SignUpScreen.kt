package com.harness.app.screens.signup

import androidx.compose.foundation.layout.fillMaxWidth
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
import com.harness.app.design.components.AuthFooter
import com.harness.app.design.components.BrandHeader
import com.harness.app.design.components.ScreenTitle
import com.harness.app.design.components.EmailField
import com.harness.app.design.components.FieldHint
import com.harness.app.design.components.HarnessButton
import com.harness.app.design.components.FormColumn
import com.harness.app.design.components.ErrorBanner
import com.harness.app.design.components.FieldError
import com.harness.app.design.components.PasswordField
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource

@Composable
internal fun SignUpScreen(viewModel: SignUpViewModel) {
    val state by viewModel.state.collectAsState()
    var isPasswordRevealed by rememberSaveable { mutableStateOf(false) }
    var isConfirmationRevealed by rememberSaveable { mutableStateOf(false) }
    val passwordFocus = remember { FocusRequester() }
    val confirmationFocus = remember { FocusRequester() }

    FormColumn {
        BrandHeader()
        ScreenTitle(stringResource(R.string.auth_sign_up))
        EmailField(
            value = state.email,
            onValueChange = viewModel::onEmailChange,
            onNext = { passwordFocus.requestFocus() },
            isError = state.emailError != null,
            supportingText = fieldError(state.emailError),
            modifier = Modifier.fillMaxWidth(),
        )
        PasswordField(
            value = state.password,
            onValueChange = viewModel::onPasswordChange,
            label = stringResource(R.string.auth_password),
            isRevealed = isPasswordRevealed,
            onRevealChange = { isPasswordRevealed = it },
            contentType = ContentType.NewPassword,
            imeAction = ImeAction.Next,
            onImeAction = { confirmationFocus.requestFocus() },
            isError = state.passwordError != null,
            supportingText = fieldError(state.passwordError) ?: { FieldHint(stringResource(R.string.auth_password_hint)) },
            modifier = Modifier.fillMaxWidth().focusRequester(passwordFocus),
        )
        PasswordField(
            value = state.confirmation,
            onValueChange = viewModel::onConfirmationChange,
            label = stringResource(R.string.auth_confirm_password),
            isRevealed = isConfirmationRevealed,
            onRevealChange = { isConfirmationRevealed = it },
            contentType = ContentType.NewPassword,
            imeAction = ImeAction.Done,
            onImeAction = viewModel::submit,
            isError = state.confirmationError != null,
            supportingText = fieldError(state.confirmationError),
            modifier = Modifier.fillMaxWidth().focusRequester(confirmationFocus),
        )
        state.message?.let { ErrorBanner(stringResource(AuthErrorFormatter.message(it))) }
        HarnessButton(
            text = stringResource(R.string.auth_sign_up),
            loading = state.isSending,
            enabled = state.canSubmit,
            onClick = viewModel::submit,
            modifier = Modifier.fillMaxWidth(),
        )
        AuthFooter(
            prompt = stringResource(R.string.auth_have_account),
            action = stringResource(R.string.auth_log_in),
            onClick = viewModel::showLogIn,
        )
    }
}

/** The field's error under it, announced by TalkBack; `null` hides the line. */
private fun fieldError(error: SignUpError?): (@Composable () -> Unit)? =
    error?.let { { FieldError(stringResource(AuthErrorFormatter.message(it))) } }
