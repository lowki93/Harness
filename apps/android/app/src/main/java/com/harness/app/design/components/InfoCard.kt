package com.harness.app.design.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import com.harness.app.design.theme.Dimens
import com.harness.app.design.theme.MonoTextStyle

/** Bordered card with a small [label] over a monospace [value] (for example the signed-in email). */
@Composable
internal fun InfoCard(label: String, value: String, modifier: Modifier = Modifier) {
    Surface(
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(Dimens.BorderHairline, MaterialTheme.colorScheme.outlineVariant),
        modifier = modifier.fillMaxWidth().semantics(mergeDescendants = true) { },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(Dimens.Space8), modifier = Modifier.padding(Dimens.Space16)) {
            Text(text = label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(text = value, style = MonoTextStyle, color = MaterialTheme.colorScheme.onSurface)
        }
    }
}
