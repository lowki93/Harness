package com.harness.app.design.components.field

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.harness.app.design.tokens.Spacing

/**
 * A [label] above its field, as in the mockups. TalkBack gets the label through the field's own
 * `contentDescription`, so the visible text is hidden from it to avoid a double announcement.
 */
@Composable
internal fun LabeledField(label: String, modifier: Modifier = Modifier, field: @Composable (Modifier) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xs), modifier = modifier) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clearAndSetSemantics { },
        )
        // The field stretches over the label column, whose width the caller sets.
        field(Modifier.fillMaxWidth().semantics { contentDescription = label })
    }
}
