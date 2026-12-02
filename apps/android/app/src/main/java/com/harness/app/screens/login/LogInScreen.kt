package com.harness.app.screens.login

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
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.content.AuthFooter
import com.harness.app.design.components.field.EmailField
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.field.PasswordField
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.StringMessage
import com.harness.app.design.formatter.stringResource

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
        banner(state)?.let { ErrorBanner(stringResource(it), Modifier.fillMaxWidth()) }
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

/** Missing input and server failures share the one banner on Log in. */
private fun banner(state: LogInUiState): StringMessage? =
    state.credentialsError?.let { AuthErrorFormatter.message(it) }
        ?: state.error?.let { AuthErrorFormatter.message(it, AuthErrorFormatter.Context.LogIn) }
