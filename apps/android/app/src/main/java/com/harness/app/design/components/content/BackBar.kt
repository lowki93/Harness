package com.harness.app.design.components.content

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.harness.app.R
import com.harness.app.design.tokens.Size

/** A pushed screen's top row: Back at the start, the screen title centred on the same line, a heading for TalkBack. */
@Composable
internal fun BackBar(title: String, onBack: () -> Unit, modifier: Modifier = Modifier, backEnabled: Boolean = true) {
    Box(contentAlignment = Alignment.Center, modifier = modifier.defaultMinSize(minHeight = Size.Xl)) {
        TextButton(
            onClick = onBack,
            enabled = backEnabled,
            modifier = Modifier.align(Alignment.CenterStart).defaultMinSize(minHeight = Size.Xl),
        ) {
            Text(stringResource(R.string.back))
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.semantics { heading() },
        )
    }
}
