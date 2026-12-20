package com.harness.app.screens.secondfactor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import com.harness.app.design.components.content.AuthFooter
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.FieldError
import com.harness.app.design.components.feedback.FieldHint
import com.harness.app.design.components.field.CodeField
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.button.HarnessButtonVariant
import com.harness.app.design.tokens.Spacing

/** Verify it's you: Use passkey or Send a code by email, then the code boxes with Verify (D14, D26). Back to log in ends the step. */
@Composable
internal fun SecondFactorScreen(viewModel: SecondFactorViewModel) {
    val state by viewModel.state.collectAsState()
    val isCode = state.step == SecondFactorStep.EmailCode

    FormColumn(modifier = Modifier.fillMaxSize()) {
        Column {
            ScreenTitle(stringResource(R.string.second_factor_title))
            Text(
                text = stringResource(if (isCode) R.string.second_factor_message_code else R.string.second_factor_message_choice),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (isCode) {
            Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xs)) {
                CodeField(
                    value = state.code,
                    onValueChange = viewModel::onCodeChange,
                    isError = state.codeError != null,
                    enabled = !state.isWorking,
                    onDone = viewModel::verify,
                    modifier = Modifier.fillMaxWidth(),
                )
                val codeError = state.codeError
                if (codeError != null) {
                    FieldError(stringResource(AuthErrorFormatter.message(codeError, AuthErrorFormatter.Context.SecondFactor)))
                } else {
                    FieldHint(stringResource(R.string.second_factor_hint))
                }
            }
        }
        state.error?.let {
            ErrorBanner(stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.SecondFactor)), Modifier.fillMaxWidth())
        }
        if (isCode) {
            HarnessButton(
                text = stringResource(R.string.second_factor_verify),
                loading = state.isWorking,
                enabled = state.canVerify,
                onClick = viewModel::verify,
                modifier = Modifier.fillMaxWidth(),
            )
            HarnessButton(
                text = stringResource(R.string.second_factor_resend),
                variant = HarnessButtonVariant.Secondary,
                enabled = !state.isWorking,
                onClick = viewModel::resend,
                modifier = Modifier.fillMaxWidth(),
            )
            HarnessButton(
                text = stringResource(R.string.second_factor_use_passkey_instead),
                variant = HarnessButtonVariant.Secondary,
                enabled = !state.isWorking,
                onClick = viewModel::showChoice,
                modifier = Modifier.fillMaxWidth(),
            )
        } else {
            HarnessButton(
                text = stringResource(R.string.second_factor_use_passkey),
                loading = state.isWorking,
                onClick = viewModel::usePasskey,
                modifier = Modifier.fillMaxWidth(),
            )
            HarnessButton(
                text = stringResource(R.string.second_factor_send_code),
                variant = HarnessButtonVariant.Secondary,
                enabled = !state.isWorking,
                onClick = viewModel::showEmailCode,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        AuthFooter(
            prompt = stringResource(R.string.second_factor_back_prompt),
            action = stringResource(R.string.second_factor_back_action),
            onClick = viewModel::showLogIn,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
