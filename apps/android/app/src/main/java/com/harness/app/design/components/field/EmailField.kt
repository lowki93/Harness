package com.harness.app.design.components.field

import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.harness.app.R
import com.harness.app.design.style.button.harnessFocusRing
import com.harness.app.design.style.textfield.harnessTextFieldColors
import com.harness.app.design.tokens.ControlSize

/** Labelled email field offered to autofill as the account username (AC18, AC19); IME Next moves on. */
@Composable
internal fun EmailField(
    value: String,
    onValueChange: (String) -> Unit,
    onNext: () -> Unit,
    modifier: Modifier = Modifier,
    isError: Boolean = false,
    supportingText: (@Composable () -> Unit)? = null,
) {
    LabeledField(label = stringResource(R.string.auth_email), modifier = modifier) { labelled ->
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = true,
        isError = isError,
        supportingText = supportingText,
        shape = MaterialTheme.shapes.small,
        colors = harnessTextFieldColors(),
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Email,
            capitalization = KeyboardCapitalization.None,
            autoCorrectEnabled = false,
            imeAction = ImeAction.Next,
        ),
        keyboardActions = KeyboardActions(onNext = { onNext() }),
        modifier = labelled.defaultMinSize(minHeight = ControlSize.Field).semantics { contentType = ContentType.Username + ContentType.EmailAddress },
    )
    }
}
