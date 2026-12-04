package com.harness.app.screens.changepassword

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
import com.harness.app.design.components.feedback.FieldHint
import com.harness.app.design.components.field.PasswordField
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.button.HarnessButtonVariant

/** Change password: current, new and confirmation fields, Change password and Cancel (D12). */
@Composable
internal fun ChangePasswordScreen(viewModel: ChangePasswordViewModel) {
    val state by viewModel.state.collectAsState()
    var isCurrentRevealed by rememberSaveable { mutableStateOf(false) }
    var isNewRevealed by rememberSaveable { mutableStateOf(false) }
    var isConfirmationRevealed by rememberSaveable { mutableStateOf(false) }
    val newFocus = remember { FocusRequester() }
    val confirmationFocus = remember { FocusRequester() }

    FormColumn(modifier = Modifier.fillMaxSize()) {
        BrandHeader()
        ScreenTitle(stringResource(R.string.change_password_title))
        PasswordField(
            value = state.currentPassword,
            onValueChange = viewModel::onCurrentPasswordChange,
            label = stringResource(R.string.auth_current_password),
            isRevealed = isCurrentRevealed,
            onRevealChange = { isCurrentRevealed = it },
            contentType = ContentType.Password,
            imeAction = ImeAction.Next,
            onImeAction = { newFocus.requestFocus() },
            onBlur = { viewModel.onFieldBlur(ChangePasswordViewModel.Field.Current) },
            isError = state.currentPasswordError != null || state.isCurrentPasswordIncorrect,
            supportingText = when {
                state.isCurrentPasswordIncorrect ->
                    ({ FieldError(stringResource(AuthErrorFormatter.message(AuthError.IncorrectPassword, AuthErrorFormatter.Context.ChangePassword))) })
                else -> fieldError(state.currentPasswordError)
            },
            modifier = Modifier.fillMaxWidth(),
        )
        PasswordField(
            value = state.newPassword,
            onValueChange = viewModel::onNewPasswordChange,
            label = stringResource(R.string.auth_new_password),
            isRevealed = isNewRevealed,
            onRevealChange = { isNewRevealed = it },
            contentType = ContentType.NewPassword,
            imeAction = ImeAction.Next,
            onImeAction = { confirmationFocus.requestFocus() },
            onBlur = { viewModel.onFieldBlur(ChangePasswordViewModel.Field.New) },
            isError = state.newPasswordError != null,
            supportingText = fieldError(state.newPasswordError) ?: { FieldHint(stringResource(R.string.auth_password_hint)) },
            modifier = Modifier.fillMaxWidth().focusRequester(newFocus),
        )
        PasswordField(
            value = state.confirmation,
            onValueChange = viewModel::onConfirmationChange,
            label = stringResource(R.string.auth_confirm_new_password),
            isRevealed = isConfirmationRevealed,
            onRevealChange = { isConfirmationRevealed = it },
            contentType = ContentType.NewPassword,
            imeAction = ImeAction.Done,
            onImeAction = viewModel::submit,
            onBlur = { viewModel.onFieldBlur(ChangePasswordViewModel.Field.Confirmation) },
            isError = state.confirmationError != null,
            supportingText = fieldError(state.confirmationError),
            modifier = Modifier.fillMaxWidth().focusRequester(confirmationFocus),
        )
        state.error?.let {
            ErrorBanner(
                stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.ChangePassword)),
                Modifier.fillMaxWidth(),
            )
        }
        HarnessButton(
            text = stringResource(R.string.change_password_submit),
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
