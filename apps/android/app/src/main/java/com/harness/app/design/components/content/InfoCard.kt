package com.harness.app.design.components.content

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import com.harness.app.design.style.card.cardBackground
import com.harness.app.design.tokens.MonoTextStyle
import com.harness.app.design.tokens.Spacing

/** Bordered card with a small [label] over a monospace [value] (for example the signed-in email). */
@Composable
internal fun InfoCard(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Xs),
        modifier = modifier.cardBackground().padding(Spacing.Md).semantics(mergeDescendants = true) { },
    ) {
        Text(text = label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(text = value, style = MonoTextStyle, color = MaterialTheme.colorScheme.onSurface)
    }
}
