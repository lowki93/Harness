package com.harness.app.design.tokens

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes

/** Radius 8 for controls (small, medium), 12 for cards (large). */
internal val HarnessShapes = Shapes(
    small = RoundedCornerShape(Radius.Control),
    medium = RoundedCornerShape(Radius.Control),
    large = RoundedCornerShape(Radius.Card),
)
