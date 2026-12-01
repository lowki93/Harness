package com.harness.app.design.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/** Primary [HarnessButton] that is disabled with a spinner while a request runs (AC17). */
@Composable
internal fun SubmitButton(
    text: String,
    isSending: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    HarnessButton(text = text, onClick = onClick, modifier = modifier, loading = isSending, enabled = enabled)
}
