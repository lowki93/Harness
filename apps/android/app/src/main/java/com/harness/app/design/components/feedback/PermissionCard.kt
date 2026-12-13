package com.harness.app.design.components.feedback

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.style.button.HarnessButtonVariant
import com.harness.app.design.style.card.bannerBackground
import com.harness.app.design.style.card.cardBackground
import com.harness.app.design.tokens.Spacing
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion

/** The in-context ask for notifications on the first visit to the Notifications tab (D21): "Not now" is a plain link, "Allow" the main action. Both are at least 48 dp. */
@Composable
internal fun PermissionCard(
    title: String,
    body: String,
    allowLabel: String,
    notNowLabel: String,
    onAllow: () -> Unit,
    onNotNow: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xs), modifier = modifier.cardBackground().padding(Spacing.Md)) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.semantics { heading() },
        )
        Text(text = body, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(
            horizontalArrangement = Arrangement.spacedBy(Spacing.Xs, Alignment.End),
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth(),
        ) {
            HarnessButton(text = notNowLabel, onClick = onNotNow, variant = HarnessButtonVariant.AccentLink)
            HarnessButton(text = allowLabel, onClick = onAllow)
        }
    }
}

/**
 * Notification settings when the system permission is off: the push switches keep working, this only says why nothing shows
 * on the phone and offers the way out. Announced politely when it appears (AC27).
 */
@Composable
internal fun BlockedBanner(title: String, body: String, actionLabel: String, onAction: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Xxs),
        modifier = modifier.bannerBackground().padding(Spacing.Md).semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.error,
            modifier = Modifier.semantics { heading() },
        )
        Text(text = body, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onErrorContainer)
        HarnessButton(text = actionLabel, onClick = onAction, variant = HarnessButtonVariant.DangerLink)
    }
}
