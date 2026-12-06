package com.harness.app.design.components.control

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.runtime.remember
import androidx.compose.foundation.interaction.MutableInteractionSource
import com.harness.app.design.style.button.HarnessButtonDefaults
import com.harness.app.design.style.button.HarnessButtonVariant
import com.harness.app.design.style.focus.harnessFocusRing
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.design.tokens.Spacing
import com.harness.app.design.tokens.Stroke

/**
 * Button sized by its caller (full width on the account screens). While [loading] it keeps its label, shows a 16 dp spinner and is disabled, so a request
 * cannot be sent twice (AC9, AC22).
 */
@Composable
internal fun HarnessButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: HarnessButtonVariant = HarnessButtonVariant.Primary,
    loading: Boolean = false,
    enabled: Boolean = true,
) {
    val sized = modifier.defaultMinSize(minHeight = HarnessButtonDefaults.Height)
    val isEnabled = enabled && !loading
    val colors = HarnessButtonDefaults.colors(variant)
    val shape = MaterialTheme.shapes.small
    val interaction = remember { MutableInteractionSource() }
    val ringed = sized.harnessFocusRing(interaction, shape)
    val content: @Composable () -> Unit = { ButtonContent(text, loading) }
    when (variant) {
        HarnessButtonVariant.Primary -> Button(
            onClick = onClick,
            modifier = ringed,
            enabled = isEnabled,
            shape = shape,
            colors = colors,
            interactionSource = interaction,
        ) { content() }
        HarnessButtonVariant.Danger -> OutlinedButton(
            onClick = onClick,
            modifier = ringed,
            enabled = isEnabled,
            shape = shape,
            colors = colors,
            border = BorderStroke(
                Stroke.Xs,
                HarnessTheme.palette.dangerBorder.let { if (isEnabled) it else it.copy(alpha = HarnessButtonDefaults.DisabledAlpha) },
            ),
            interactionSource = interaction,
        ) { content() }
        HarnessButtonVariant.AccentLink, HarnessButtonVariant.DangerLink -> TextButton(
            onClick = onClick,
            modifier = ringed,
            enabled = isEnabled,
            shape = shape,
            colors = colors,
            interactionSource = interaction,
        ) { content() }
        HarnessButtonVariant.Secondary -> OutlinedButton(
            onClick = onClick,
            modifier = ringed,
            enabled = isEnabled,
            shape = shape,
            colors = colors,
            border = BorderStroke(Stroke.Xs, MaterialTheme.colorScheme.outline),
            interactionSource = interaction,
        ) { content() }
    }
}

@Composable
private fun ButtonContent(text: String, loading: Boolean) {
    Row(horizontalArrangement = Arrangement.spacedBy(Spacing.Xs), verticalAlignment = Alignment.CenterVertically) {
        Text(text)
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(HarnessButtonDefaults.SpinnerSize),
                color = LocalContentColor.current,
                strokeWidth = HarnessButtonDefaults.SpinnerStroke,
            )
        }
    }
}
