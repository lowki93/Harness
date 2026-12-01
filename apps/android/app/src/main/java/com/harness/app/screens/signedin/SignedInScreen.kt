package com.harness.app.screens.signedin

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import com.harness.app.R
import com.harness.app.design.components.BrandHeader
import com.harness.app.design.components.HarnessButton
import com.harness.app.design.components.HarnessButtonVariant
import com.harness.app.design.theme.Dimens

@Composable
internal fun SignedInScreen(viewModel: SignedInViewModel) {
    val state by viewModel.state.collectAsState()

    Column(
        verticalArrangement = Arrangement.spacedBy(Dimens.Space32),
        modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(Dimens.Space24),
    ) {
        BrandHeader(title = stringResource(R.string.app_name))
        Surface(
            shape = MaterialTheme.shapes.large,
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(Dimens.Space8), modifier = Modifier.padding(20.dp)) {
                Text(
                    text = stringResource(R.string.auth_signed_in_as),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    text = state.email,
                    style = MaterialTheme.typography.bodyLarge,
                    fontFamily = FontFamily.Monospace,
                )
            }
        }
        Spacer(Modifier.weight(1f))
        HarnessButton(
            text = stringResource(R.string.auth_log_out),
            onClick = viewModel::logOut,
            variant = HarnessButtonVariant.Secondary,
            loading = state.isLoggingOut,
        )
    }
}
