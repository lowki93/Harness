package com.harness.app.design.components.field

import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.remember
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
import com.harness.app.design.style.focus.harnessFocusRing
import com.harness.app.design.style.textfield.harnessTextFieldColors
import com.harness.app.design.tokens.Size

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
    onBlur: () -> Unit = {},
) {
    LabeledField(label = label, modifier = modifier) { labelled ->
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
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
            val eyeInteraction = remember { MutableInteractionSource() }
            IconButton(
                interactionSource = eyeInteraction,
                modifier = Modifier.size(Size.Xl).harnessFocusRing(eyeInteraction, CircleShape),
                onClick = { onRevealChange(!isRevealed) },
            ) {
                Icon(
                    painter = painterResource(if (isRevealed) R.drawable.ic_visibility_off else R.drawable.ic_visibility),
                    contentDescription = stringResource(if (isRevealed) R.string.auth_hide_password else R.string.auth_show_password),
                )
            }
        },
        modifier = labelled.onFocusLost(onBlur).defaultMinSize(minHeight = Size.Xl).semantics { this.contentType = contentType },
    )
    }
}
