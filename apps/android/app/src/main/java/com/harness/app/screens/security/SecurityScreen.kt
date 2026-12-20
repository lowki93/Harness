package com.harness.app.screens.security

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import com.harness.app.R
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.design.components.content.BackBar
import com.harness.app.design.components.content.FormColumn
import com.harness.app.design.components.content.InfoCard
import com.harness.app.design.components.control.HarnessButton
import com.harness.app.design.components.feedback.FieldHint
import com.harness.app.design.components.feedback.Placeholder
import com.harness.app.design.style.button.HarnessButtonVariant
import com.harness.app.design.style.card.cardBackground
import com.harness.app.design.tokens.Size
import com.harness.app.design.tokens.Spacing

/**
 * Sign-in & security: Back, the title, the read-only two-factor row with a pointer to the web (AC12), secondary buttons to Change email,
 * Change password and Devices, then Delete account as a full-width danger button at the bottom.
 */
@Composable
internal fun SecurityScreen(viewModel: SecurityViewModel) {
    val state by viewModel.state.collectAsState()
    FormColumn(modifier = Modifier.fillMaxSize()) {
        BackBar(stringResource(R.string.security_title), onBack = viewModel::back, modifier = Modifier.fillMaxWidth())
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.Xs)) {
            TwoFactorRow(state, Modifier.fillMaxWidth())
            FieldHint(stringResource(R.string.security_two_factor_hint))
        }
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
        Spacer(Modifier.weight(1f))
        HarnessButton(
            text = stringResource(R.string.signed_in_delete_account),
            onClick = viewModel::deleteUser,
            variant = HarnessButtonVariant.Danger,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun TwoFactorRow(state: SecurityUiState, modifier: Modifier = Modifier) {
    val label = stringResource(R.string.security_two_factor_label)
    val status = state.twoFactor
    when {
        status != null -> InfoCard(label = label, value = twoFactorValue(status), modifier = modifier)
        state.isLoading -> TwoFactorPlaceholder(label, modifier)
        else -> InfoCard(label = label, value = stringResource(R.string.security_two_factor_unavailable), modifier = modifier)
    }
}

@Composable
private fun twoFactorValue(status: TwoFactorStatus): String =
    if (status.isEnabled) {
        pluralStringResource(R.plurals.security_two_factor_on, status.passkeyCount, status.passkeyCount)
    } else {
        stringResource(R.string.security_two_factor_off)
    }

/** The static placeholder shaped like the row (ADR-0036), read by TalkBack as one element while the status loads. */
@Composable
private fun TwoFactorPlaceholder(label: String, modifier: Modifier = Modifier) {
    val loading = stringResource(R.string.security_two_factor_loading)
    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Xs),
        modifier = modifier.cardBackground().padding(Spacing.Md).clearAndSetSemantics { contentDescription = loading },
    ) {
        Text(text = label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Placeholder(Modifier.width(Size.Xxxxl).height(Size.Xxs))
    }
}
