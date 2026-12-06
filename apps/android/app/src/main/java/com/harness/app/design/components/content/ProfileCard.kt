package com.harness.app.design.components.content

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import com.harness.app.R
import com.harness.app.core.model.Profile
import com.harness.app.design.style.card.cardBackground
import com.harness.app.design.tokens.MonoTextStyle
import com.harness.app.design.tokens.Spacing

/**
 * The Signed-in header card: the avatar, then the full name and @username when set, and the email always (D10).
 * A user with no profile sees the initials of the email and the email alone (AC25).
 */
@Composable
internal fun ProfileCard(profile: Profile, modifier: Modifier = Modifier) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.cardBackground().padding(Spacing.Md).semantics(mergeDescendants = true) { },
    ) {
        Avatar(initials = profile.initials, imageUrl = profile.avatarUrl, size = AvatarSize.Card)
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xxs)) {
            profile.fullName?.let {
                Text(text = it, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
            }
            profile.username?.let {
                Text(
                    text = stringResource(R.string.profile_card_username, it),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Text(text = profile.email, style = MonoTextStyle, color = MaterialTheme.colorScheme.onSurface)
        }
    }
}
