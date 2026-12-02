package com.harness.app.design.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import com.harness.app.design.tokens.DarkPalette
import com.harness.app.design.tokens.HarnessPalette
import com.harness.app.design.tokens.HarnessShapes
import com.harness.app.design.tokens.HarnessTypography
import com.harness.app.design.tokens.LightPalette

private val LocalPalette = staticCompositionLocalOf { DarkPalette }

/** Tokens without a Material 3 role (text-muted, danger-border) are read here. */
internal object HarnessTheme {
    val palette: HarnessPalette
        @Composable
        @ReadOnlyComposable
        get() = LocalPalette.current
}

/** Maps the design tokens onto Material 3 roles. Dynamic colour is deliberately not used. */
internal fun harnessColorScheme(palette: HarnessPalette, isDark: Boolean): ColorScheme {
    val base = if (isDark) androidx.compose.material3.darkColorScheme() else androidx.compose.material3.lightColorScheme()
    return base.copy(
        primary = palette.accent,
        onPrimary = palette.onAccent,
        background = palette.background,
        onBackground = palette.text,
        surface = palette.surface,
        onSurface = palette.text,
        surfaceVariant = palette.field,
        onSurfaceVariant = palette.textSecondary,
        outline = palette.borderField,
        outlineVariant = palette.border,
        error = palette.danger,
        errorContainer = palette.dangerBackground,
        onErrorContainer = palette.danger,
    )
}

/** App theme: light or dark with the system. */
@Composable
internal fun HarnessTheme(isDark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val palette = if (isDark) DarkPalette else LightPalette
    CompositionLocalProvider(LocalPalette provides palette) {
        MaterialTheme(
            colorScheme = harnessColorScheme(palette, isDark),
            typography = HarnessTypography,
            shapes = HarnessShapes,
            content = content,
        )
    }
}
