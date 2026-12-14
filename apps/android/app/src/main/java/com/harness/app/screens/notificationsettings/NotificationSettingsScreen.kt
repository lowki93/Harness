package com.harness.app.screens.notificationsettings

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.harness.app.R
import com.harness.app.core.model.NotificationChannel
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.model.NotificationType
import com.harness.app.design.components.content.BackBar
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.control.SwitchRow
import com.harness.app.design.components.feedback.BlockedBanner
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.Placeholder
import com.harness.app.design.components.feedback.PlaceholderShape
import com.harness.app.design.formatter.NotificationFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.card.cardBackground
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing

/** Notification settings: one card per notification type with an Email and a Push switch, each saved as soon as it is flipped (D16, D18). */
@Composable
internal fun NotificationSettingsScreen(viewModel: NotificationSettingsViewModel) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    // Back from system settings: the banner follows what the user allowed there.
    LifecycleResumeEffect(Unit) {
        viewModel.onShown()
        onPauseOrDispose { }
    }
    FormColumn(modifier = Modifier.fillMaxSize()) {
        BackBar(stringResource(R.string.notification_settings_title), onBack = viewModel::back, modifier = Modifier.fillMaxWidth())
        if (state.isPushBlocked) {
            BlockedBanner(
                title = stringResource(R.string.push_blocked_title),
                body = stringResource(R.string.push_blocked_body),
                actionLabel = stringResource(R.string.push_blocked_action),
                onAction = {
                    context.startActivity(
                        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
                    )
                },
                modifier = Modifier.fillMaxWidth(),
            )
        }
        state.error?.let { ErrorBanner(stringResource(NotificationFormatter.error(it)), Modifier.fillMaxWidth()) }
        if (state.isLoading) {
            LoadingState()
        }
        state.settings?.let { settings ->
            SettingsGroup(
                type = NotificationType.NewSignIn,
                title = stringResource(R.string.notification_settings_new_sign_in),
                hint = stringResource(R.string.notification_settings_new_sign_in_hint),
                settings = settings,
                enabled = !state.isSaving,
                onChange = viewModel::set,
            )
            SettingsGroup(
                type = NotificationType.DeviceLoggedOut,
                title = stringResource(R.string.notification_settings_device_logged_out),
                hint = stringResource(R.string.notification_settings_device_logged_out_hint),
                settings = settings,
                enabled = !state.isSaving,
                onChange = viewModel::set,
            )
            Text(
                text = stringResource(R.string.notification_settings_security_emails),
                style = MaterialTheme.typography.labelMedium,
                color = HarnessTheme.palette.textMuted,
            )
        }
    }
}

/** Two static placeholder groups, one per notification type (a title bar over a card of two label-and-switch rows), announced once as "Loading settings". */
@Composable
private fun LoadingState() {
    val label = stringResource(R.string.notification_settings_loading)
    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Md),
        modifier = Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = label },
    ) {
        repeat(2) {
            Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xs)) {
                Placeholder(Modifier.width(Size.Xxxxl).height(Size.Xxs))
                Column(modifier = Modifier.fillMaxWidth().cardBackground()) {
                    LoadingRow()
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    LoadingRow()
                }
            }
        }
    }
}

@Composable
private fun LoadingRow() {
    Row(
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().height(Size.Xxxl).padding(horizontal = Spacing.Md),
    ) {
        Placeholder(Modifier.width(Size.Xxxxl).height(Size.Xxs))
        Placeholder(Modifier.width(Size.Xxl).height(Size.Sm), PlaceholderShape.Pill)
    }
}

@Composable
private fun SettingsGroup(
    type: NotificationType,
    title: String,
    hint: String,
    settings: NotificationSettings,
    enabled: Boolean,
    onChange: (NotificationType, NotificationChannel, Boolean) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xs)) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.semantics { heading() },
        )
        Column(modifier = Modifier.fillMaxWidth().cardBackground()) {
            ChannelRow(type, NotificationChannel.Email, title, stringResource(R.string.notification_settings_email), settings, enabled, onChange)
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            ChannelRow(type, NotificationChannel.Push, title, stringResource(R.string.notification_settings_push), settings, enabled, onChange)
        }
        Text(
            text = hint,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = Spacing.Xs),
        )
    }
}

@Composable
private fun ChannelRow(
    type: NotificationType,
    channel: NotificationChannel,
    title: String,
    label: String,
    settings: NotificationSettings,
    enabled: Boolean,
    onChange: (NotificationType, NotificationChannel, Boolean) -> Unit,
) {
    SwitchRow(
        label = label,
        description = stringResource(R.string.notification_settings_switch_description, title, label),
        checked = settings[type][channel],
        onCheckedChange = { onChange(type, channel, it) },
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
    )
}
