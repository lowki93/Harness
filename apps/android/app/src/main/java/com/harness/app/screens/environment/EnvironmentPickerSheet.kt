package com.harness.app.screens.environment

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import com.harness.app.R
import com.harness.app.design.tokens.Spacing

/** Debug builds only: opened by shaking the device. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EnvironmentPickerSheet(viewModel: EnvironmentPickerViewModel) {
    val state by viewModel.state.collectAsState()
    if (!state.isVisible) return
    ModalBottomSheet(onDismissRequest = viewModel::dismiss) {
        Column(modifier = Modifier.fillMaxWidth().padding(bottom = Spacing.Lg)) {
            Text(
                text = stringResource(R.string.environment_picker_title),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(horizontal = Spacing.Lg),
            )
            state.items.forEach { item ->
                ListItem(
                    headlineContent = { Text(item.environment.label) },
                    supportingContent = { Text(item.environment.baseUrl) },
                    trailingContent = { if (item.isActive) Text("✓") },
                    modifier = Modifier.clickable { viewModel.select(item.environment) },
                )
            }
        }
    }
}
