package com.harness.app.design.components.content

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import com.harness.app.design.components.feedback.Placeholder
import com.harness.app.design.components.feedback.PlaceholderShape
import com.harness.app.design.tokens.Radius
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing

/** A static stand-in for one [NotificationRow] while the list loads: same paddings and icon tile, then title, time and body bars. The caller owns the semantics. */
@Composable
internal fun NotificationRowPlaceholder(modifier: Modifier = Modifier) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(Spacing.Sm),
        verticalAlignment = Alignment.Top,
        modifier = modifier.padding(horizontal = Spacing.Md, vertical = Spacing.Sm),
    ) {
        Placeholder(Modifier.size(Size.Md).clip(RoundedCornerShape(Radius.Md)), PlaceholderShape.Tile)
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xxs), modifier = Modifier.weight(1f)) {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.Xs), verticalAlignment = Alignment.CenterVertically) {
                Placeholder(Modifier.width(Size.Xxxxl).height(Size.Xxs))
                Placeholder(Modifier.width(Size.Xl).height(Size.Xxxs))
            }
            Placeholder(Modifier.fillMaxWidth(0.8f).height(Size.Xxxs))
        }
    }
}
