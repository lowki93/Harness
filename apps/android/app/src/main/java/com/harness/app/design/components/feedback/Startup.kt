package com.harness.app.design.components.feedback

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.harness.app.design.components.brand.Monogram
import com.harness.app.design.components.brand.MonogramSize
import com.harness.app.design.tokens.ControlSize
import com.harness.app.design.tokens.Spacing

/** Startup state: the large monogram and an accent spinner on the background. The caller sizes it (fill the screen). */
@Composable
internal fun Startup(modifier: Modifier = Modifier) {
    Column(
        verticalArrangement = Arrangement.spacedBy(Spacing.Lg, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = modifier.background(MaterialTheme.colorScheme.background),
    ) {
        Monogram(size = MonogramSize.Startup)
        CircularProgressIndicator(
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(ControlSize.StartupSpinner),
        )
    }
}
