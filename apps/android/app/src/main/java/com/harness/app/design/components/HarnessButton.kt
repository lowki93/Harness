package com.harness.app.design.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonColors
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.runtime.remember
import androidx.compose.foundation.interaction.MutableInteractionSource
import com.harness.app.design.theme.Dimens

/** Named variants of the one button control (ADR-0019): Primary for the main action, Secondary for the rest. */
internal enum class HarnessButtonVariant { Primary, Secondary }

internal object HarnessButtonDefaults {
    /** Height of both variants. */
    val Height: Dp = Dimens.ButtonHeight

    /** Disabled content and container stay readable: 38% alpha on the enabled colour, as Material does. */
    const val DisabledAlpha = 0.38f

    val SpinnerSize: Dp = Dimens.SpinnerSize
    val SpinnerStroke: Dp = Dimens.SpinnerStroke

    @Composable
    fun colors(variant: HarnessButtonVariant): ButtonColors {
        val scheme = MaterialTheme.colorScheme
        return when (variant) {
            HarnessButtonVariant.Primary -> ButtonDefaults.buttonColors(
                containerColor = scheme.primary,
                contentColor = scheme.onPrimary,
                disabledContainerColor = scheme.primary.copy(alpha = DisabledAlpha),
                disabledContentColor = scheme.onPrimary.copy(alpha = DisabledAlpha),
            )
            HarnessButtonVariant.Secondary -> ButtonDefaults.outlinedButtonColors(
                containerColor = Color.Transparent,
                contentColor = scheme.onSurface,
                disabledContainerColor = Color.Transparent,
                disabledContentColor = scheme.onSurface.copy(alpha = DisabledAlpha),
            )
        }
    }
}

/**
 * Full-width button. While [loading] it keeps its label, shows a 16 dp spinner and is disabled, so a request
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
    val sized = modifier.fillMaxWidth().defaultMinSize(minHeight = HarnessButtonDefaults.Height)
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
        HarnessButtonVariant.Secondary -> OutlinedButton(
            onClick = onClick,
            modifier = ringed,
            enabled = isEnabled,
            shape = shape,
            colors = colors,
            border = BorderStroke(Dimens.BorderHairline, MaterialTheme.colorScheme.outline),
            interactionSource = interaction,
        ) { content() }
    }
}

@Composable
private fun ButtonContent(text: String, loading: Boolean) {
    Row(horizontalArrangement = Arrangement.spacedBy(Dimens.Space8), verticalAlignment = Alignment.CenterVertically) {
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
