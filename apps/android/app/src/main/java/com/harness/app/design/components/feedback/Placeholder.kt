package com.harness.app.design.components.feedback

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import com.harness.app.design.tokens.Radius

/** The shape a [Placeholder] stands in for. */
internal enum class PlaceholderShape { Bar, Circle, Pill, Tile }

/**
 * A static, `outlineVariant` (the `border` token) block standing in for content that is still loading (a bar for text, a circle for an avatar, a pill for a switch, a
 * tile for an icon). It never sizes itself: the caller passes the size through [modifier] and owns the loading semantics.
 */
@Composable
internal fun Placeholder(modifier: Modifier = Modifier, shape: PlaceholderShape = PlaceholderShape.Bar) {
    val clipShape = when (shape) {
        PlaceholderShape.Circle, PlaceholderShape.Pill -> CircleShape
        PlaceholderShape.Tile -> RoundedCornerShape(Radius.Md)
        PlaceholderShape.Bar -> RoundedCornerShape(Radius.Sm)
    }
    Box(modifier.clip(clipShape).background(MaterialTheme.colorScheme.outlineVariant))
}
