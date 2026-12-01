package com.harness.app.screens.signedin

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.harness.app.R
import com.harness.app.design.components.SubmitButton

@Composable
internal fun SignedInScreen(viewModel: SignedInViewModel) {
    val state by viewModel.state.collectAsState()

    Column(
        verticalArrangement = Arrangement.spacedBy(24.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp),
    ) {
        Text(
            text = stringResource(R.string.auth_signed_in_as),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(text = state.email, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        SubmitButton(
            text = stringResource(R.string.auth_log_out),
            isSending = state.isLoggingOut,
            enabled = !state.isLoggingOut,
            onClick = viewModel::logOut,
        )
    }
}
