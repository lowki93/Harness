package com.harness.app.design.style.button

import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Shape
import com.harness.app.design.tokens.Stroke

/** Accent ring drawn while the control has keyboard focus (AC19); pass the control's own [interactionSource]. */
@Composable
internal fun Modifier.harnessFocusRing(
    interactionSource: InteractionSource,
    shape: Shape = MaterialTheme.shapes.small,
): Modifier {
    val focused by interactionSource.collectIsFocusedAsState()
    return if (focused) border(Stroke.FocusRing, MaterialTheme.colorScheme.primary, shape) else this
}
