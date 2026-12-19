package com.harness.app.screens.notifications

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.harness.app.R
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationType
import com.harness.app.design.components.content.NotificationRow
import com.harness.app.design.components.content.NotificationRowPlaceholder
import com.harness.app.design.components.content.ScreenTitle
import com.harness.app.design.components.feedback.ErrorBanner
import com.harness.app.design.components.feedback.PermissionCard
import com.harness.app.design.formatter.NotificationFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing
import java.time.Instant
import java.time.ZoneId

/**
 * The Notifications tab: the list, newest first, new ones marked, or the empty state. It reads and marks everything read each
 * time it shows and each time the app returns to the foreground while it shows (D17, D36).
 */
@Composable
internal fun NotificationsScreen(viewModel: NotificationsViewModel) {
    val state by viewModel.state.collectAsState()
    LifecycleResumeEffect(Unit) {
        viewModel.onShown()
        onPauseOrDispose { viewModel.onHidden() }
    }

    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Sm),
        modifier = Modifier.fillMaxSize().safeDrawingPadding(),
    ) {
        ScreenTitle(stringResource(R.string.notifications_title), Modifier.padding(horizontal = Spacing.Lg, vertical = Spacing.Sm))
        if (state.showsPermissionCard) {
            val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
                viewModel.onPermissionCardAnswered()
            }
            PermissionCard(
                title = stringResource(R.string.push_permission_title),
                body = stringResource(R.string.push_permission_body),
                allowLabel = stringResource(R.string.push_permission_allow),
                notNowLabel = stringResource(R.string.push_permission_not_now),
                onAllow = {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    } else {
                        viewModel.onPermissionCardAnswered()
                    }
                },
                onNotNow = viewModel::onPermissionCardAnswered,
                modifier = Modifier.fillMaxWidth().padding(horizontal = Spacing.Md),
            )
        }
        state.error?.let { ErrorBanner(stringResource(NotificationFormatter.error(it)), Modifier.fillMaxWidth().padding(horizontal = Spacing.Md)) }
        when {
            state.isLoading -> LoadingState()
            state.isEmpty -> EmptyState()
            else -> NotificationList(state.items)
        }
    }
}

@Composable
private fun LoadingState() {
    val label = stringResource(R.string.notifications_loading)
    Column(modifier = Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = label }) {
        repeat(3) {
            NotificationRowPlaceholder(Modifier.fillMaxWidth())
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
    }
}

@Composable
private fun EmptyState() {
    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Xs, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier.fillMaxSize().padding(Spacing.Lg),
    ) {
        Icon(
            painter = painterResource(R.drawable.ic_notifications),
            contentDescription = null,
            tint = HarnessTheme.palette.textMuted,
            modifier = Modifier.size(Size.Md),
        )
        Text(
            text = stringResource(R.string.notifications_empty_title),
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Text(
            text = stringResource(R.string.notifications_empty_body),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun NotificationList(items: List<NotificationItem>) {
    val locale = LocalConfiguration.current.locales[0]
    val now = remember(items) { Instant.now() }
    val zone = remember { ZoneId.systemDefault() }
    val unknownDevice = stringResource(R.string.devices_unknown)
    val yesterday = stringResource(R.string.notification_yesterday)
    LazyColumn(modifier = Modifier.fillMaxSize()) {
        items(items, key = { it.id }) { item ->
            val title = stringResource(NotificationFormatter.title(item))
            val body = stringResource(NotificationFormatter.body(item, unknownDevice))
            val time = NotificationFormatter.time(item.createdAt, now, zone, locale, yesterday)
            val isSignIn = item.type == NotificationType.NewSignIn
            NotificationRow(
                icon = painterResource(if (isSignIn) R.drawable.ic_login else R.drawable.ic_logout),
                iconTint = if (isSignIn) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                title = title,
                body = body,
                time = time,
                isUnread = !item.isRead,
                description = if (item.isRead) stringResource(R.string.notification_row_description, title, body, time)
                else stringResource(R.string.notification_row_unread_description, title, body, time),
                modifier = Modifier.fillMaxWidth(),
            )
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
        item {
            Text(
                text = stringResource(R.string.notifications_footer),
                style = MaterialTheme.typography.labelMedium,
                color = HarnessTheme.palette.textMuted,
                modifier = Modifier.fillMaxWidth().padding(Spacing.Md),
            )
        }
    }
}
