package com.harness.app.design.components.brand

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import com.harness.app.design.tokens.Radius
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Stroke

/** Monogram sizes of the design system: the brand header tile and the startup tile. */
internal enum class MonogramSize(val tile: Dp, val radius: Dp, val border: Dp, val fontSize: Float) {
    Header(
        tile = Size.MonogramHeader,
        radius = Radius.MonogramHeader,
        border = Stroke.MonogramHeader,
        fontSize = Size.MonogramHeaderGlyph,
    ),
    Startup(
        tile = Size.MonogramStartup,
        radius = Radius.MonogramStartup,
        border = Stroke.MonogramStartup,
        fontSize = Size.MonogramStartupGlyph,
    ),
}

/** The `H_` mark: monospace semibold accent text in an accent-outlined tile. Decorative, hidden from TalkBack. */
@Composable
internal fun Monogram(modifier: Modifier = Modifier, size: MonogramSize = MonogramSize.Header) {
    val accent = MaterialTheme.colorScheme.primary
    Surface(
        shape = RoundedCornerShape(size.radius),
        color = Color.Transparent,
        border = BorderStroke(size.border, accent),
        modifier = modifier.size(size.tile).clearAndSetSemantics { },
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(
                text = "H_",
                color = accent,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.SemiBold,
                fontSize = size.fontSize.sp,
            )
        }
    }
}
