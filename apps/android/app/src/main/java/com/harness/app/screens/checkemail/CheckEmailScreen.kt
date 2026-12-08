package com.harness.app.screens.checkemail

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
import com.harness.app.design.components.content.AuthFooter
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.content.ScreenTitle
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

/** Check your email: the code boxes, Verify, Resend code with its countdown, and Back to log in (D18). */
@Composable
internal fun CheckEmailScreen(viewModel: CheckEmailViewModel) {
    val state by viewModel.state.collectAsState()
    val codeFocus = remember { FocusRequester() }
    // Focus on the first box when the screen shows (AC3).
    LaunchedEffect(Unit) { codeFocus.requestFocus() }

    FormColumn(modifier = Modifier.fillMaxSize()) {
        ScreenTitle(stringResource(R.string.check_email_title))
        Column {
            Text(
                text = stringResource(R.string.check_email_message),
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
                FieldError(stringResource(AuthErrorFormatter.message(codeError, AuthErrorFormatter.Context.Verify)))
            } else {
                FieldHint(stringResource(R.string.check_email_hint))
            }
        }
        if (state.showsLinkNotice) {
            ErrorBanner(stringResource(R.string.auth_notice_code_link), Modifier.fillMaxWidth())
        }
        state.error?.let {
            ErrorBanner(
                stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.Verify)),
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
        AuthFooter(
            prompt = stringResource(R.string.check_email_back_prompt),
            action = stringResource(R.string.check_email_back_action),
            onClick = viewModel::backToLogIn,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** TalkBack hears when the countdown starts and ends, never each second (AC9, D15): one spoken message per change. */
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
