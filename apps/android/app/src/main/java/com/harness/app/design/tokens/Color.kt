package com.harness.app.design.tokens

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/**
 * The design tokens of docs/design/README.md, one palette per appearance. The only file with colour literals.
 * Most tokens map onto Material 3 roles in [harnessColorScheme]; [textMuted], [dangerBorder] and the notification tokens have no role
 * and are read through `HarnessTheme.palette`.
 */
@Immutable
internal data class HarnessPalette(
    val background: Color,
    val surface: Color,
    val field: Color,
    val border: Color,
    val borderField: Color,
    val text: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val accent: Color,
    val onAccent: Color,
    val danger: Color,
    val dangerBackground: Color,
    val dangerBorder: Color,
    /** Selected-tab fill of the navigation bar (`tab-indicator`). */
    val tabIndicator: Color,
    /** Fill of an unread notification row (`unread-bg`). */
    val unreadBackground: Color,
    /** Unread-count badge fill and its count (`badge`, `on-badge`). */
    val badge: Color,
    val onBadge: Color,
)

internal val DarkPalette = HarnessPalette(
    background = Color(0xFF0E1211),
    surface = Color(0xFF161C1A),
    field = Color(0xFF1B2220),
    border = Color(0xFF26302D),
    borderField = Color(0xFF5E716B),
    text = Color(0xFFE6F2EE),
    textSecondary = Color(0xFF9DB3AC),
    textMuted = Color(0xFF7E948E),
    accent = Color(0xFF5DCAA5),
    onAccent = Color(0xFF04342C),
    danger = Color(0xFFF28B82),
    dangerBackground = Color(0xFF2A1716),
    dangerBorder = Color(0xFF5C2B28),
    tabIndicator = Color(0xFF1F3A32),
    unreadBackground = Color(0xFF12201C),
    badge = Color(0xFFF2B8B5),
    onBadge = Color(0xFF601410),
)

internal val LightPalette = HarnessPalette(
    background = Color(0xFFF5F8F7),
    surface = Color(0xFFFFFFFF),
    field = Color(0xFFFFFFFF),
    border = Color(0xFFD5DEDB),
    borderField = Color(0xFF7A8C87),
    text = Color(0xFF0F1A17),
    textSecondary = Color(0xFF4A5E58),
    textMuted = Color(0xFF5F716C),
    accent = Color(0xFF0F6E56),
    onAccent = Color(0xFFFFFFFF),
    danger = Color(0xFFB3261E),
    dangerBackground = Color(0xFFFCEBEA),
    dangerBorder = Color(0xFFF2B8B5),
    tabIndicator = Color(0xFFD3EDE5),
    unreadBackground = Color(0xFFEAF4F1),
    badge = Color(0xFFB3261E),
    onBadge = Color(0xFFFFFFFF),
)
