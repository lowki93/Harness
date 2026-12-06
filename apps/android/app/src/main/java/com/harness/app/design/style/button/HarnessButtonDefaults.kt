package com.harness.app.design.style.button

import androidx.compose.material3.ButtonColors
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import com.harness.app.design.tokens.Opacity
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Stroke

internal object HarnessButtonDefaults {
    /** Height of every variant (48 dp, above the touch target minimum). */
    val Height: Dp = Size.Xxl

    /** Disabled content and container stay readable: 40% alpha on the enabled colour (Opacity.Sm, nearest to Material 38%). */
    const val DisabledAlpha = Opacity.Sm

    val SpinnerSize: Dp = Size.Xxs
    val SpinnerStroke: Dp = Stroke.Md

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
            HarnessButtonVariant.Danger -> ButtonDefaults.outlinedButtonColors(
                containerColor = scheme.errorContainer,
                contentColor = scheme.error,
                disabledContainerColor = scheme.errorContainer.copy(alpha = DisabledAlpha),
                disabledContentColor = scheme.error.copy(alpha = DisabledAlpha),
            )
            HarnessButtonVariant.AccentLink -> ButtonDefaults.textButtonColors(
                containerColor = Color.Transparent,
                contentColor = scheme.primary,
                disabledContainerColor = Color.Transparent,
                disabledContentColor = scheme.primary.copy(alpha = DisabledAlpha),
            )
            HarnessButtonVariant.DangerLink -> ButtonDefaults.textButtonColors(
                containerColor = Color.Transparent,
                contentColor = scheme.error,
                disabledContainerColor = Color.Transparent,
                disabledContentColor = scheme.error.copy(alpha = DisabledAlpha),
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
