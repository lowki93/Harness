package com.harness.app.design.components.field

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import com.harness.app.R
import com.harness.app.core.model.VerificationCode
import com.harness.app.design.tokens.CodeTextStyle
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Stroke

/**
 * Six one-digit boxes over one hidden real input named "Verification code" (D18). Stateless: the caller owns [value]
 * and keeps digits only (`VerificationCode.sanitize`), so typing, backspace, paste and one-time-code autofill
 * (`ContentType.SmsOtpCode`) all arrive through [onValueChange] as one string. The boxes are hidden from TalkBack,
 * which reads the input only; the caller shows the error line under it. Boxes are 48 dp wide and [Size.CodeBox] high,
 * spread over the width the caller gives.
 */
@Composable
internal fun CodeField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    isError: Boolean = false,
    enabled: Boolean = true,
    onDone: () -> Unit = {},
) {
    val description = stringResource(R.string.check_email_code_label)
    var isFocused by remember { mutableStateOf(false) }
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        enabled = enabled,
        singleLine = true,
        textStyle = CodeTextStyle,
        // The digits are drawn by the boxes; the input itself shows nothing.
        cursorBrush = SolidColor(Color.Transparent),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { onDone() }),
        modifier = modifier
            .onFocusChanged { isFocused = it.isFocused }
            .semantics {
                contentDescription = description
                contentType = ContentType.SmsOtpCode
            },
        decorationBox = {
            Row(
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth().clearAndSetSemantics { },
            ) {
                repeat(VerificationCode.LENGTH) { index ->
                    CodeBox(
                        digit = value.getOrNull(index)?.toString().orEmpty(),
                        isActive = isFocused && enabled && index == minOf(value.length, VerificationCode.LENGTH - 1),
                        isError = isError,
                        showCaret = value.length == index,
                    )
                }
            }
        },
    )
}

@Composable
private fun CodeBox(digit: String, isActive: Boolean, isError: Boolean, showCaret: Boolean) {
    val scheme = MaterialTheme.colorScheme
    val border = when {
        isError -> BorderStroke(Stroke.Sm, scheme.error)
        isActive -> BorderStroke(Stroke.Md, scheme.primary)
        else -> BorderStroke(Stroke.Xs, scheme.outline)
    }
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .width(Size.Xl)
            .height(Size.CodeBox)
            .background(scheme.surfaceVariant, MaterialTheme.shapes.small)
            .border(border, MaterialTheme.shapes.small),
    ) {
        Text(text = digit, style = CodeTextStyle, color = scheme.onSurface, textAlign = TextAlign.Center)
        if (isActive && showCaret) {
            Box(Modifier.width(Stroke.Md).height(Size.Xs).background(if (isError) scheme.error else scheme.primary))
        }
    }
}
