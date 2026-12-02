package com.harness.app.screens.signedin

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import com.harness.app.R
import com.harness.app.design.components.brand.BrandHeader
import com.harness.app.design.components.content.HarnessButton
import com.harness.app.design.style.button.HarnessButtonVariant
import com.harness.app.design.components.content.InfoCard
import com.harness.app.design.tokens.Spacing

@Composable
internal fun SignedInScreen(viewModel: SignedInViewModel) {
    val state by viewModel.state.collectAsState()

    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Xl),
        modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(Spacing.Lg),
    ) {
        BrandHeader()
        InfoCard(label = stringResource(R.string.auth_signed_in_as), value = state.email, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.weight(1f))
        HarnessButton(
            text = stringResource(R.string.auth_log_out),
            onClick = viewModel::logOut,
            variant = HarnessButtonVariant.Secondary,
            loading = state.isLoggingOut,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
