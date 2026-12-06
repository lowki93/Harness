package com.harness.app.screens.profile

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.harness.app.R
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.FullName
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.content.Avatar
import com.harness.app.design.components.content.AvatarSize
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.FieldError
import com.harness.app.design.components.feedback.FieldHint
import com.harness.app.design.components.field.LabeledField
import com.harness.app.design.components.field.onFocusLost
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.textfield.harnessTextFieldColors
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing

/** Profile: the avatar, then username and full name in one form with one Save (D12). The photo actions come with T10. */
@Composable
internal fun ProfileScreen(viewModel: ProfileViewModel) {
    val state by viewModel.state.collectAsState()
    val fullNameFocus = remember { FocusRequester() }
    val hint = stringResource(R.string.profile_username_hint)

    FormColumn(modifier = Modifier.fillMaxSize()) {
        BrandHeader()
        TextButton(onClick = viewModel::back, modifier = Modifier.defaultMinSize(minHeight = Size.Xl)) {
            Text(stringResource(R.string.profile_back))
        }
        ScreenTitle(stringResource(R.string.profile_title))
        state.profile?.let {
            Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxWidth()) {
                Avatar(initials = it.initials, imageUrl = it.avatarUrl, size = AvatarSize.Profile)
            }
        }
        if (state.isLoading) {
            val loading = stringResource(R.string.profile_loading)
            CircularProgressIndicator(modifier = Modifier.semantics { contentDescription = loading })
        }
        LabeledField(label = stringResource(R.string.profile_username), modifier = Modifier.fillMaxWidth()) { labelled ->
            OutlinedTextField(
                value = state.username,
                onValueChange = viewModel::onUsernameChange,
                singleLine = true,
                prefix = { Text("@") },
                isError = state.usernameError != null || state.isUsernameTaken,
                supportingText = {
                    when {
                        state.isUsernameTaken ->
                            FieldError(stringResource(AuthErrorFormatter.message(AuthError.UsernameTaken, AuthErrorFormatter.Context.Profile)))
                        state.usernameError != null -> FieldError(stringResource(AuthErrorFormatter.message(state.usernameError!!)))
                        else -> FieldHint(hint)
                    }
                },
                shape = MaterialTheme.shapes.small,
                colors = harnessTextFieldColors(),
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Ascii,
                    capitalization = KeyboardCapitalization.None,
                    autoCorrectEnabled = false,
                    imeAction = ImeAction.Next,
                ),
                keyboardActions = KeyboardActions(onNext = { fullNameFocus.requestFocus() }),
                modifier = labelled
                    .onFocusLost { viewModel.onFieldBlur(ProfileViewModel.Field.Username) }
                    .defaultMinSize(minHeight = Size.Xl)
                    .semantics { contentType = ContentType.Username },
            )
        }
        LabeledField(label = stringResource(R.string.profile_full_name), modifier = Modifier.fillMaxWidth()) { labelled ->
            OutlinedTextField(
                value = state.fullName,
                onValueChange = viewModel::onFullNameChange,
                singleLine = true,
                isError = state.fullNameError != null,
                supportingText = {
                    state.fullNameError?.let { FieldError(stringResource(AuthErrorFormatter.message(it))) }
                        ?: FieldHint(stringResource(R.string.profile_full_name_hint, FullName.MAXIMUM_LENGTH))
                },
                shape = MaterialTheme.shapes.small,
                colors = harnessTextFieldColors(),
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Text,
                    capitalization = KeyboardCapitalization.Words,
                    imeAction = ImeAction.Done,
                ),
                keyboardActions = KeyboardActions(onDone = { viewModel.save() }),
                modifier = labelled
                    .onFocusLost { viewModel.onFieldBlur(ProfileViewModel.Field.FullName) }
                    .focusRequester(fullNameFocus)
                    .defaultMinSize(minHeight = Size.Xl)
                    .semantics { contentType = ContentType.PersonFullName },
            )
        }
        state.error?.let {
            ErrorBanner(
                stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.Profile)),
                Modifier.fillMaxWidth(),
            )
        }
        HarnessButton(
            text = stringResource(R.string.profile_save),
            loading = state.isSubmitting,
            enabled = state.canSave,
            onClick = viewModel::save,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
