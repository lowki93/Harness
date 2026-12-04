package com.harness.app.screens.forgotpassword

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import com.harness.app.R
import com.harness.app.core.model.CredentialsError
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.content.AuthFooter
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.FieldError
import com.harness.app.design.components.field.EmailField
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource

/** Reset your password: the email, Send code, and Back to log in (D10). */
@Composable
internal fun ForgotPasswordScreen(viewModel: ForgotPasswordViewModel) {
    val state by viewModel.state.collectAsState()

    FormColumn(modifier = Modifier.fillMaxSize()) {
        BrandHeader()
        ScreenTitle(stringResource(R.string.forgot_password_title))
        Text(
            text = stringResource(R.string.forgot_password_message),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        EmailField(
            value = state.email,
            onValueChange = viewModel::onEmailChange,
            onNext = viewModel::submit,
            isError = state.emailError != null,
            supportingText = fieldError(state.emailError),
            onBlur = viewModel::onEmailBlur,
            modifier = Modifier.fillMaxWidth(),
        )
        state.error?.let {
            ErrorBanner(
                stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.Verify)),
                Modifier.fillMaxWidth(),
            )
        }
        HarnessButton(
            text = stringResource(R.string.forgot_password_send),
            loading = state.isSending,
            enabled = state.canSubmit,
            onClick = viewModel::submit,
            modifier = Modifier.fillMaxWidth(),
        )
        AuthFooter(
            prompt = stringResource(R.string.check_email_back_prompt),
            action = stringResource(R.string.check_email_back_action),
            onClick = viewModel::backToLogIn,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** The field's error under it, announced by TalkBack; `null` hides the line. */
private fun fieldError(error: CredentialsError?): (@Composable () -> Unit)? =
    error?.let { { FieldError(stringResource(AuthErrorFormatter.message(it))) } }
