package com.harness.app.screens.login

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
import com.harness.app.design.components.BrandHeader
import com.harness.app.design.components.ScreenTitle
import com.harness.app.design.components.AuthFooter
import com.harness.app.design.components.EmailField
import com.harness.app.design.components.FormColumn
import com.harness.app.design.components.ErrorBanner
import com.harness.app.design.components.PasswordField
import com.harness.app.design.components.HarnessButton
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource

@Composable
internal fun LogInScreen(viewModel: LogInViewModel) {
    val state by viewModel.state.collectAsState()
    var isPasswordRevealed by rememberSaveable { mutableStateOf(false) }
    val passwordFocus = remember { FocusRequester() }

    FormColumn {
        BrandHeader()
        ScreenTitle(stringResource(R.string.auth_log_in))
        EmailField(
            value = state.email,
            onValueChange = viewModel::onEmailChange,
            onNext = { passwordFocus.requestFocus() },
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
            modifier = Modifier.fillMaxWidth().focusRequester(passwordFocus),
        )
        state.error?.let { ErrorBanner(stringResource(AuthErrorFormatter.message(it))) }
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
        )
    }
}
