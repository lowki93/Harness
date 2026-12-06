package com.harness.app.screens.devices

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.border
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import com.harness.app.R
import com.harness.app.core.model.Device
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.FieldHint
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.style.button.HarnessButtonVariant
import com.harness.app.design.style.card.cardBackground
import com.harness.app.design.tokens.Radius
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing
import com.harness.app.design.tokens.Stroke
import java.time.Instant
import java.time.ZoneId
import java.util.Locale

/** Devices: this device first, then the others with a Log out each, and "Log out of all other devices" (AC2 to AC7). */
@Composable
internal fun DevicesScreen(viewModel: DevicesViewModel) {
    val state by viewModel.state.collectAsState()
    val locale = LocalConfiguration.current.locales[0]
    val zone = ZoneId.systemDefault()
    val now = Instant.now()

    FormColumn(modifier = Modifier.fillMaxSize()) {
        BrandHeader()
        TextButton(onClick = viewModel::back, modifier = Modifier.defaultMinSize(minHeight = Size.Xl)) {
            Text(stringResource(R.string.devices_back))
        }
        ScreenTitle(stringResource(R.string.devices_title))
        FieldHint(stringResource(R.string.devices_hint))
        state.error?.let {
            ErrorBanner(stringResource(AuthErrorFormatter.message(it, AuthErrorFormatter.Context.Devices)), Modifier.fillMaxWidth())
        }
        if (state.isLoading) {
            val loading = stringResource(R.string.devices_loading)
            CircularProgressIndicator(modifier = Modifier.semantics { contentDescription = loading })
        }
        state.devices.forEach { device ->
            DeviceRow(
                device = device,
                now = now,
                zone = zone,
                locale = locale,
                enabled = !state.isBusy,
                onLogOut = { viewModel.logOut(device.id) },
                modifier = Modifier.fillMaxWidth(),
            )
        }
        // Polite live region: TalkBack announces the status when it appears (AC7).
        if (state.didLogOutOthers) {
            Text(
                text = stringResource(R.string.devices_log_out_others_done),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        state.loggedOutDevice?.let { loggedOut ->
            Text(
                text = stringResource(R.string.devices_log_out_done, loggedOut.name ?: stringResource(R.string.devices_unknown)),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        if (state.hasOtherDevices) {
            HarnessButton(
                text = stringResource(R.string.devices_log_out_others),
                onClick = viewModel::requestLogOutOthers,
                variant = HarnessButtonVariant.Danger,
                enabled = !state.isBusy,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }

    if (state.isConfirmingLogOutOthers) {
        AlertDialog(
            onDismissRequest = viewModel::dismissLogOutOthers,
            containerColor = MaterialTheme.colorScheme.surface,
            titleContentColor = MaterialTheme.colorScheme.onSurface,
            textContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
            title = { Text(stringResource(R.string.devices_log_out_others_title)) },
            text = { Text(stringResource(R.string.devices_log_out_others_message)) },
            dismissButton = {
                TextButton(onClick = viewModel::dismissLogOutOthers, modifier = Modifier.defaultMinSize(minHeight = Size.Xl)) {
                    Text(stringResource(R.string.auth_cancel))
                }
            },
            confirmButton = {
                TextButton(
                    onClick = viewModel::confirmLogOutOthers,
                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.defaultMinSize(minHeight = Size.Xl),
                ) {
                    Text(stringResource(R.string.auth_log_out))
                }
            },
        )
    }
}

/** One device: label, dates and, for another device, its Log out. The whole row reads as one item to TalkBack. */
@Composable
private fun DeviceRow(
    device: Device,
    now: Instant,
    zone: ZoneId,
    locale: Locale,
    enabled: Boolean,
    onLogOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val label = device.label ?: stringResource(R.string.devices_unknown)
    val signedIn = formatDay(device.signedInAt, zone, locale)
    val dates = if (isToday(device.lastActiveAt, now, zone)) {
        stringResource(R.string.devices_dates_active_today, signedIn)
    } else {
        stringResource(R.string.devices_dates_last_active, signedIn, formatDay(device.lastActiveAt, zone, locale))
    }
    Row(
        horizontalArrangement = Arrangement.spacedBy(Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.cardBackground().padding(Spacing.Md),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xxs), modifier = Modifier.weight(1f)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(Spacing.Xs),
                verticalArrangement = Arrangement.spacedBy(Spacing.Xxs),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurface,
                )
                if (device.isCurrent) ThisDeviceBadge()
            }
            Text(text = dates, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (!device.isCurrent) {
            val description = stringResource(R.string.devices_log_out_description, label)
            HarnessButton(
                text = stringResource(R.string.auth_log_out),
                onClick = onLogOut,
                variant = HarnessButtonVariant.Secondary,
                enabled = enabled,
                modifier = Modifier.semantics { contentDescription = description },
            )
        }
    }
}

@Composable
private fun ThisDeviceBadge(modifier: Modifier = Modifier) {
    Text(
        text = stringResource(R.string.devices_this_device),
        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
        color = MaterialTheme.colorScheme.primary,
        modifier = modifier
            .border(Stroke.Xs, MaterialTheme.colorScheme.primary, MaterialTheme.shapes.small)
            .padding(horizontal = Spacing.Xs, vertical = Spacing.Xxs),
    )
}
