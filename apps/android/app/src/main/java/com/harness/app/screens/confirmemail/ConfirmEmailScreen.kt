package com.harness.app.screens.confirmemail

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import com.harness.app.R
import com.harness.app.design.components.content.BackBar
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.FieldError
import com.harness.app.design.components.feedback.FieldHint
import com.harness.app.design.components.field.CodeField
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.CountdownFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.button.HarnessButtonVariant
import com.harness.app.design.tokens.MonoTextStyle
import com.harness.app.design.tokens.Spacing
import com.harness.app.screens.checkemail.CountdownAnnouncement

/** Confirm email: the code boxes, Verify, Resend code with its countdown, and Cancel (D13, D14). */
@Composable
internal fun ConfirmEmailScreen(viewModel: ConfirmEmailViewModel) {
    val state by viewModel.state.collectAsState()
    val codeFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { codeFocus.requestFocus() }
    // The system back leaves like the Back button: it cancels the change on this device (D18).
    BackHandler(onBack = viewModel::back)

    FormColumn(modifier = Modifier.fillMaxSize()) {
        BackBar(stringResource(R.string.confirm_email_title), onBack = viewModel::back, modifier = Modifier.fillMaxWidth(), backEnabled = !state.isSending)
        Column {
            Text(
                text = stringResource(R.string.confirm_email_message),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(text = state.email, style = MonoTextStyle, color = MaterialTheme.colorScheme.onBackground)
        }
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xs)) {
            CodeField(
                value = state.code,
                onValueChange = viewModel::onCodeChange,
                isError = state.codeError != null,
                enabled = !state.isSending,
                onDone = viewModel::verify,
                modifier = Modifier.fillMaxWidth().focusRequester(codeFocus),
            )
            val codeError = state.codeError
            if (codeError != null) {
                FieldError(stringResource(AuthErrorFormatter.message(codeError, AuthErrorFormatter.Context.ConfirmEmail)))
            } else {
                FieldHint(stringResource(R.string.check_email_hint))
            }
        }
        if (state.showsLinkNotice) {
            ErrorBanner(stringResource(R.string.auth_notice_code_link), Modifier.fillMaxWidth())
        }
        state.error?.let {
            ErrorBanner(
                stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.ConfirmEmail)),
                Modifier.fillMaxWidth(),
            )
        }
        HarnessButton(
            text = stringResource(R.string.check_email_verify),
            loading = state.isSending,
            enabled = state.canVerify,
            onClick = viewModel::verify,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = if (state.resendSeconds > 0) {
                stringResource(R.string.check_email_resend_countdown, CountdownFormatter.format(state.resendSeconds))
            } else {
                stringResource(R.string.check_email_resend)
            },
            variant = HarnessButtonVariant.Secondary,
            enabled = state.canResend,
            onClick = viewModel::resend,
            modifier = Modifier.fillMaxWidth(),
        )
        CountdownAnnouncer(state.countdownAnnouncement)
    }
}

/** TalkBack hears when the countdown starts and ends, never each second (D13): one spoken message per change. */
@Composable
private fun CountdownAnnouncer(announcement: CountdownAnnouncement?) {
    val view = LocalView.current
    val text = when (announcement) {
        CountdownAnnouncement.Started -> stringResource(R.string.check_email_countdown_started)
        CountdownAnnouncement.Ended -> stringResource(R.string.check_email_countdown_ended)
        null -> null
    }
    LaunchedEffect(announcement) {
        if (text != null) view.announceForAccessibility(text)
    }
}
