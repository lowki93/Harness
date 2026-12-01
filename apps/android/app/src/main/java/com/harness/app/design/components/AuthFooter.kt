package com.harness.app.design.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.defaultMinSize
import com.harness.app.design.theme.Dimens

/** Footer line "[prompt] [action]" where the action is a 48 dp text button, e.g. "No account yet? Sign up". */
@Composable
internal fun AuthFooter(prompt: String, action: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.fillMaxWidth(),
    ) {
        Text(text = prompt, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        val interaction = remember { MutableInteractionSource() }
        TextButton(
            onClick = onClick,
            interactionSource = interaction,
            modifier = Modifier.defaultMinSize(minHeight = Dimens.MinTarget).harnessFocusRing(interaction),
        ) { Text(action) }
    }
}
