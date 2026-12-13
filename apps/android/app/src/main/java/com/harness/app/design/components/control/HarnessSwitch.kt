package com.harness.app.design.components.control

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.design.tokens.Opacity
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing

/** On: `accent` track with an `on-accent` thumb; off: `border-field` outline and thumb on the page background. Drawn only, never focusable alone. */
@Composable
private fun HarnessSwitch(checked: Boolean, enabled: Boolean) {
    val palette = HarnessTheme.palette
    Switch(
        checked = checked,
        onCheckedChange = null,
        enabled = enabled,
        colors = SwitchDefaults.colors(
            checkedTrackColor = palette.accent,
            checkedThumbColor = palette.onAccent,
            checkedBorderColor = palette.accent,
            uncheckedTrackColor = palette.background,
            uncheckedThumbColor = palette.borderField,
            uncheckedBorderColor = palette.borderField,
            disabledCheckedTrackColor = palette.accent,
            disabledCheckedThumbColor = palette.onAccent,
            disabledCheckedBorderColor = palette.accent,
            disabledUncheckedTrackColor = palette.background,
            disabledUncheckedThumbColor = palette.borderField,
            disabledUncheckedBorderColor = palette.borderField,
        ),
    )
}

/**
 * A labelled on/off row (SwitchRow, 56 dp): the whole row is the target, one `switch` element named [description]
 * (for example "New sign-in, Email") whose state TalkBack reads. Disabled it keeps its value at reduced opacity.
 */
@Composable
internal fun SwitchRow(
    label: String,
    description: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    Row(
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = Size.Xxxl)
            .alpha(if (enabled) 1f else Opacity.Lg)
            .toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onCheckedChange)
            .padding(horizontal = Spacing.Md)
            .semantics { contentDescription = description },
    ) {
        Text(text = label, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface)
        HarnessSwitch(checked = checked, enabled = enabled)
    }
}
