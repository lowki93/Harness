package com.harness.app.design.components.content

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.design.tokens.Radius
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing

/**
 * One notification (NotificationRow): an icon tile in [iconTint], the [title] and [body], the [time] and, when [isUnread], an
 * `accent` dot and the `unread-bg` fill. It reads as one element, [description] ("Unread, New sign-in, ..."), so the dot is never
 * the only mark; it is not interactive in v1.
 */
@Composable
internal fun NotificationRow(
    icon: Painter,
    iconTint: Color,
    title: String,
    body: String,
    time: String,
    isUnread: Boolean,
    description: String,
    modifier: Modifier = Modifier,
) {
    val palette = HarnessTheme.palette
    Row(
        horizontalArrangement = Arrangement.spacedBy(Spacing.Sm),
        verticalAlignment = Alignment.Top,
        modifier = modifier
            .fillMaxWidth()
            .background(if (isUnread) palette.unreadBackground else Color.Transparent)
            .padding(horizontal = Spacing.Md, vertical = Spacing.Sm)
            .clearAndSetSemantics { contentDescription = description },
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.size(Size.Md).clip(RoundedCornerShape(Radius.Md)).background(MaterialTheme.colorScheme.surfaceVariant),
        ) {
            Icon(painter = icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(Size.Xs))
        }
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xxs), modifier = Modifier.weight(1f)) {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.Xs), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(text = time, style = MaterialTheme.typography.labelMedium, color = palette.textMuted)
                if (isUnread) {
                    Box(Modifier.size(Size.Xxxs).clip(CircleShape).background(palette.accent))
                }
            }
            Text(text = body, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
