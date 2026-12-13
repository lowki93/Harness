package com.harness.app.design.components.content

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.harness.app.R
import com.harness.app.core.model.Profile
import com.harness.app.design.components.feedback.Placeholder
import com.harness.app.design.components.feedback.PlaceholderShape
import com.harness.app.design.style.card.cardBackground
import com.harness.app.design.tokens.MonoTextStyle
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing

/**
 * The Signed-in header card: the avatar, then the full name and @username when set, and the email always (D10).
 * A user with no profile sees the initials of the email and the email alone (AC25).
 * While [isLoading] (no [profile] yet) the card shows a static loading variant with the [email] (D24, AC18); once the
 * read failed with no [profile], it shows the plain email card (AC17).
 */
@Composable
internal fun ProfileCard(email: String, profile: Profile?, isLoading: Boolean, modifier: Modifier = Modifier) {
    if (profile == null && isLoading) {
        LoadingProfileCard(email = email, modifier = modifier)
        return
    }
    val shown = profile ?: Profile(email = email)
    Row(
        horizontalArrangement = Arrangement.spacedBy(Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.cardBackground().padding(Spacing.Md).semantics(mergeDescendants = true) { },
    ) {
        Avatar(initials = shown.initials, imageUrl = shown.avatarUrl, size = AvatarSize.Card)
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xxs)) {
            shown.fullName?.let {
                Text(text = it, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
            }
            shown.username?.let {
                Text(
                    text = stringResource(R.string.profile_card_username, it),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Text(text = shown.email, style = MonoTextStyle, color = MaterialTheme.colorScheme.onSurface)
        }
    }
}

/** Avatar circle and two bars where the name and username go, then the email; static, announced once as "Loading profile". */
@Composable
private fun LoadingProfileCard(email: String, modifier: Modifier = Modifier) {
    val label = stringResource(R.string.profile_loading)
    Row(
        horizontalArrangement = Arrangement.spacedBy(Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.cardBackground().padding(Spacing.Md).clearAndSetSemantics { contentDescription = label },
    ) {
        Placeholder(Modifier.size(AvatarSize.Card), PlaceholderShape.Circle)
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xxs)) {
            Placeholder(Modifier.width(Size.Xxxxl).height(Size.Xxs))
            Placeholder(Modifier.width(Size.Xxxl).height(Size.Xxxs))
            Text(text = email, style = MonoTextStyle, color = MaterialTheme.colorScheme.onSurface)
        }
    }
}
