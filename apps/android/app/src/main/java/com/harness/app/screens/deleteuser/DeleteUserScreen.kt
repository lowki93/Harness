package com.harness.app.screens.deleteuser

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import com.harness.app.R
import com.harness.app.core.model.AuthError
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.FieldError
import com.harness.app.design.components.field.PasswordField
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.button.HarnessButtonVariant

/**
 * Delete account: the permanent warning, the current password, a danger Delete account and Cancel (D5).
 * Errors read like Change password's: incorrect password, too many attempts, else unexpected.
 */
@Composable
internal fun DeleteUserScreen(viewModel: DeleteUserViewModel) {
    val state by viewModel.state.collectAsState()
    var isPasswordRevealed by rememberSaveable { mutableStateOf(false) }

    FormColumn(modifier = Modifier.fillMaxSize()) {
        BrandHeader()
        ScreenTitle(stringResource(R.string.delete_user_title))
        Text(
            text = stringResource(R.string.delete_user_warning),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        PasswordField(
            value = state.currentPassword,
            onValueChange = viewModel::onCurrentPasswordChange,
            label = stringResource(R.string.auth_current_password),
            isRevealed = isPasswordRevealed,
            onRevealChange = { isPasswordRevealed = it },
            contentType = ContentType.Password,
            imeAction = ImeAction.Done,
            onImeAction = viewModel::submit,
            isError = state.isCurrentPasswordIncorrect,
            supportingText = if (state.isCurrentPasswordIncorrect) {
                { FieldError(stringResource(AuthErrorFormatter.message(AuthError.IncorrectPassword, AuthErrorFormatter.Context.ChangePassword))) }
            } else {
                null
            },
            modifier = Modifier.fillMaxWidth(),
        )
        state.error?.let {
            ErrorBanner(
                stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.ChangePassword)),
                Modifier.fillMaxWidth(),
            )
        }
        HarnessButton(
            text = stringResource(R.string.delete_user_submit),
            variant = HarnessButtonVariant.Danger,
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
