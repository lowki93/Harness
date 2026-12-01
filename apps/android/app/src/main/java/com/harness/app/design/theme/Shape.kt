package com.harness.app.design.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes

/** Radius 8 for controls (small, medium), 12 for cards (large). */
internal val HarnessShapes = Shapes(
    small = RoundedCornerShape(Dimens.RadiusControl),
    medium = RoundedCornerShape(Dimens.RadiusControl),
    large = RoundedCornerShape(Dimens.RadiusCard),
)
