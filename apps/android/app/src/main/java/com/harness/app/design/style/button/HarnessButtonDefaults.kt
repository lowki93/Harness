package com.harness.app.design.style.button

import androidx.compose.material3.ButtonColors
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import com.harness.app.design.tokens.ControlSize
import com.harness.app.design.tokens.Stroke

internal object HarnessButtonDefaults {
    /** Height of both variants. */
    val Height: Dp = ControlSize.Button

    /** Disabled content and container stay readable: 38% alpha on the enabled colour, as Material does. */
    const val DisabledAlpha = 0.38f

    val SpinnerSize: Dp = ControlSize.Spinner
    val SpinnerStroke: Dp = Stroke.Spinner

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
