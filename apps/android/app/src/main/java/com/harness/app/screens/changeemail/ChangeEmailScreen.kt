package com.harness.app.screens.changeemail

import androidx.compose.foundation.layout.fillMaxSize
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
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.FieldError
import com.harness.app.design.components.field.EmailField
import com.harness.app.design.components.field.PasswordField
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.button.HarnessButtonVariant

/** Change email: the new email and the current password, Send code and Cancel (D13). */
@Composable
internal fun ChangeEmailScreen(viewModel: ChangeEmailViewModel) {
    val state by viewModel.state.collectAsState()
    var isPasswordRevealed by rememberSaveable { mutableStateOf(false) }
    val passwordFocus = remember { FocusRequester() }
    val serverEmailError = state.emailServerError

    FormColumn(modifier = Modifier.fillMaxSize()) {
        BrandHeader()
        ScreenTitle(stringResource(R.string.change_email_title))
        EmailField(
            value = state.email,
            onValueChange = viewModel::onEmailChange,
            label = stringResource(R.string.auth_new_email),
            onNext = { passwordFocus.requestFocus() },
            onBlur = { viewModel.onFieldBlur(ChangeEmailViewModel.Field.Email) },
            isError = state.emailError != null || serverEmailError != null,
            supportingText = when {
                serverEmailError != null ->
                    ({ FieldError(stringResource(AuthErrorFormatter.message(serverEmailError, AuthErrorFormatter.Context.ChangeEmail))) })
                else -> fieldError(state.emailError)
            },
            modifier = Modifier.fillMaxWidth(),
        )
        PasswordField(
            value = state.password,
            onValueChange = viewModel::onPasswordChange,
            label = stringResource(R.string.auth_current_password),
            isRevealed = isPasswordRevealed,
            onRevealChange = { isPasswordRevealed = it },
            contentType = ContentType.Password,
            imeAction = ImeAction.Done,
            onImeAction = viewModel::submit,
            onBlur = { viewModel.onFieldBlur(ChangeEmailViewModel.Field.Password) },
            isError = state.passwordError != null || state.isPasswordIncorrect,
            supportingText = when {
                state.isPasswordIncorrect ->
                    ({ FieldError(stringResource(AuthErrorFormatter.message(AuthError.IncorrectPassword, AuthErrorFormatter.Context.ChangeEmail))) })
                else -> fieldError(state.passwordError)
            },
            modifier = Modifier.fillMaxWidth().focusRequester(passwordFocus),
        )
        state.error?.let {
            ErrorBanner(
                stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.ChangeEmail)),
                Modifier.fillMaxWidth(),
            )
        }
        HarnessButton(
            text = stringResource(R.string.change_email_submit),
            loading = state.isSubmitting,
            enabled = state.canSubmit,
            onClick = viewModel::submit,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = stringResource(R.string.auth_cancel),
            variant = HarnessButtonVariant.Secondary,
            enabled = !state.isSubmitting,
            onClick = viewModel::cancel,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** The field's error under it, announced by TalkBack; `null` hides the line. */
private fun fieldError(error: CredentialsError?): (@Composable () -> Unit)? =
    error?.let { { FieldError(stringResource(AuthErrorFormatter.message(it))) } }
