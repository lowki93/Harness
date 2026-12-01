package com.harness.app.design.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.harness.app.design.theme.Dimens

/** Monogram above the screen [title] and an optional [subtitle]. */
@Composable
internal fun BrandHeader(title: String, modifier: Modifier = Modifier, subtitle: String? = null) {
    Column(verticalArrangement = Arrangement.spacedBy(Dimens.Space12), modifier = modifier) {
        Monogram()
        Text(
            text = title,
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.semantics { heading() },
        )
        subtitle?.let {
            Text(text = it, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
