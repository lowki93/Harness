package com.harness.app.design.components

import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import com.harness.app.R
import com.harness.app.design.theme.Dimens

/**
 * Masked password field with a show/hide toggle (AC20). Stateless: the caller owns [isRevealed].
 * [contentType] is `ContentType.Password` on Log in and `ContentType.NewPassword` on Sign up, for autofill (AC19).
 */
@Composable
internal fun PasswordField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    isRevealed: Boolean,
    onRevealChange: (Boolean) -> Unit,
    contentType: ContentType,
    imeAction: ImeAction,
    onImeAction: () -> Unit,
    modifier: Modifier = Modifier,
    isError: Boolean = false,
    supportingText: (@Composable () -> Unit)? = null,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = true,
        isError = isError,
        supportingText = supportingText,
        shape = MaterialTheme.shapes.small,
        colors = harnessTextFieldColors(),
        visualTransformation = if (isRevealed) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Password,
            autoCorrectEnabled = false,
            imeAction = imeAction,
        ),
        keyboardActions = KeyboardActions(onAny = { onImeAction() }),
        trailingIcon = {
            IconButton(modifier = Modifier.size(Dimens.MinTarget), onClick = { onRevealChange(!isRevealed) }) {
                Icon(
                    painter = painterResource(if (isRevealed) R.drawable.ic_visibility_off else R.drawable.ic_visibility),
                    contentDescription = stringResource(if (isRevealed) R.string.auth_hide_password else R.string.auth_show_password),
                )
            }
        },
        modifier = modifier.fillMaxWidth().defaultMinSize(minHeight = Dimens.FieldHeight).semantics { this.contentType = contentType },
    )
}
