package com.harness.app.design.style.card

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.design.tokens.Stroke

/** Surface fill and hairline border on the card radius. Apply after the size, before the padding. */
@Composable
internal fun Modifier.cardBackground(): Modifier {
    val shape = MaterialTheme.shapes.large
    return background(MaterialTheme.colorScheme.surface, shape)
        .border(Stroke.Hairline, MaterialTheme.colorScheme.outlineVariant, shape)
}

/** Danger fill and border on the control radius. Apply after the size, before the padding. */
@Composable
internal fun Modifier.bannerBackground(): Modifier {
    val shape = MaterialTheme.shapes.small
    return background(MaterialTheme.colorScheme.errorContainer, shape)
        .border(Stroke.Hairline, HarnessTheme.palette.dangerBorder, shape)
}
