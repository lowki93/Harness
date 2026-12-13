package com.harness.app.design.components.content

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.clearAndSetSemantics
import coil3.compose.AsyncImage
import com.harness.app.core.model.Profile
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Stroke

/**
 * The Settings tab icon (`xs` 20): the profile photo, or the initials when there is none or it fails to load, inside a ring
 * that is `accent` when the tab is [selected] and `text-muted` otherwise (D27). It is rebuilt from [profile], so a new
 * photo shows at once (D28). Not read on its own: the tab's label names it.
 */
@Composable
internal fun TabAvatar(profile: Profile, selected: Boolean, modifier: Modifier = Modifier) {
    var failedUrl by remember { mutableStateOf<String?>(null) }
    val ring = if (selected) MaterialTheme.colorScheme.primary else HarnessTheme.palette.textMuted
    val url = profile.avatarUrl
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .size(Size.Xs)
            .clip(CircleShape)
            .border(Stroke.Sm, ring, CircleShape)
            .clearAndSetSemantics { },
    ) {
        if (url != null && url != failedUrl) {
            AsyncImage(
                model = url,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                onError = { failedUrl = url },
                modifier = Modifier.size(Size.Xs).clip(CircleShape),
            )
        } else {
            Text(text = profile.initials, style = MaterialTheme.typography.labelSmall, color = ring)
        }
    }
}
