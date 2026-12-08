package com.harness.app.screens.signedin

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.harness.app.R
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.style.button.HarnessButtonVariant
import com.harness.app.design.components.content.ProfileCard
import com.harness.app.design.formatter.AuthErrorFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.tokens.Spacing

@Composable
internal fun SignedInScreen(viewModel: SignedInViewModel) {
    val state by viewModel.state.collectAsState()
    // Reads the status a change screen left, each time this screen shows again (D27).
    LaunchedEffect(Unit) { viewModel.onShown() }

    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Xl),
        modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(Spacing.Lg),
    ) {
        BrandHeader()
        ProfileCard(email = state.email, profile = state.profile, modifier = Modifier.fillMaxWidth())
        // Polite live region: TalkBack announces "Password changed" / "Email changed" when it appears (D17, AC17).
        state.status?.let { status ->
            Text(
                text = stringResource(AuthErrorFormatter.message(status)),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        Spacer(Modifier.weight(1f))
        HarnessButton(
            text = stringResource(R.string.signed_in_edit_profile),
            onClick = viewModel::editProfile,
            variant = HarnessButtonVariant.Secondary,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = stringResource(R.string.signed_in_change_email),
            onClick = viewModel::changeEmail,
            variant = HarnessButtonVariant.Secondary,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = stringResource(R.string.signed_in_change_password),
            onClick = viewModel::changePassword,
            variant = HarnessButtonVariant.Secondary,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = stringResource(R.string.signed_in_devices),
            onClick = viewModel::devices,
            variant = HarnessButtonVariant.Secondary,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = stringResource(R.string.auth_log_out),
            onClick = viewModel::logOut,
            variant = HarnessButtonVariant.Secondary,
            loading = state.isLoggingOut,
            modifier = Modifier.fillMaxWidth(),
        )
        HarnessButton(
            text = stringResource(R.string.signed_in_delete_account),
            onClick = viewModel::deleteUser,
            variant = HarnessButtonVariant.Danger,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
