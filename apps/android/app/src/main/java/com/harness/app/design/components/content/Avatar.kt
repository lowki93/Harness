package com.harness.app.design.components.content

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.harness.app.R
import com.harness.app.design.tokens.Opacity
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Stroke

/** Avatar sizes of docs/design/README.md: 56 in the ProfileCard, 88 on the native Profile screen. */
internal object AvatarSize {
    val Card: Dp = 56.dp
    val Profile: Dp = Size.Xxxl
}

/**
 * The profile photo cropped to a circle (centre-cropped, never stretched), or the [initials] on the field colour with
 * an accent ring when there is no photo or it fails to load (AC23, AC26). One accessible "Profile photo" label for
 * both; the initials are not read separately (AC31). While [loading] a spinner covers it, the photo underneath
 * unchanged (AC18); the screen announces the progress, so the spinner has no label of its own.
 */
@Composable
internal fun Avatar(initials: String, imageUrl: String?, size: Dp, modifier: Modifier = Modifier, loading: Boolean = false) {
    var failedUrl by remember { mutableStateOf<String?>(null) }
    val label = stringResource(R.string.profile_avatar_description)
    val showsPhoto = imageUrl != null && imageUrl != failedUrl
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .clearAndSetSemantics {
                contentDescription = label
                role = Role.Image
            },
    ) {
        if (showsPhoto) {
            AsyncImage(
                model = imageUrl,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                onError = { failedUrl = imageUrl },
                modifier = Modifier.size(size),
            )
        } else {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(size)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant)
                    .border(Stroke.Md, MaterialTheme.colorScheme.primary, CircleShape),
            ) {
                Text(
                    text = initials,
                    color = MaterialTheme.colorScheme.primary,
                    style = MaterialTheme.typography.titleMedium.copy(fontSize = (size.value * INITIALS_RATIO).sp, fontWeight = FontWeight.SemiBold),
                )
            }
        }
        if (loading) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier.size(size).background(MaterialTheme.colorScheme.scrim.copy(alpha = Opacity.Md)),
            ) {
                CircularProgressIndicator(modifier = Modifier.size(Size.Md), color = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

private const val INITIALS_RATIO = 0.36f
