package com.harness.app.design.theme

import androidx.compose.ui.graphics.Color
import com.harness.app.design.tokens.DarkPalette
import com.harness.app.design.tokens.LightPalette
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.experimental.runners.Enclosed

@RunWith(Enclosed::class)
class HarnessThemeTests {

    class DarkScheme {
        private val scheme = harnessColorScheme(DarkPalette, isDark = true)

        @Test
        fun givenDarkPalette_whenMappingColours_thenPrimaryIsTheDarkAccent() {
            assertEquals(Color(0xFF5DCAA5), scheme.primary)
            assertEquals(Color(0xFF04342C), scheme.onPrimary)
        }

        @Test
        fun givenDarkPalette_whenMappingColours_thenSurfacesAndTextFollowTheTokens() {
            assertEquals(Color(0xFF0E1211), scheme.background)
            assertEquals(Color(0xFFE6F2EE), scheme.onBackground)
            assertEquals(Color(0xFF161C1A), scheme.surface)
            assertEquals(Color(0xFF1B2220), scheme.surfaceVariant)
            assertEquals(Color(0xFF9DB3AC), scheme.onSurfaceVariant)
        }

        @Test
        fun givenDarkPalette_whenMappingColours_thenBordersAndDangerFollowTheTokens() {
            assertEquals(Color(0xFF5E716B), scheme.outline)
            assertEquals(Color(0xFF26302D), scheme.outlineVariant)
            assertEquals(Color(0xFFF28B82), scheme.error)
            assertEquals(Color(0xFF2A1716), scheme.errorContainer)
            assertEquals(Color(0xFFF28B82), scheme.onErrorContainer)
        }
    }

    class LightScheme {
        private val scheme = harnessColorScheme(LightPalette, isDark = false)

        @Test
        fun givenLightPalette_whenMappingColours_thenPrimaryIsTheLightAccent() {
            assertEquals(Color(0xFF0F6E56), scheme.primary)
            assertEquals(Color(0xFFFFFFFF), scheme.onPrimary)
        }

        @Test
        fun givenLightPalette_whenMappingColours_thenBackgroundAndErrorFollowTheTokens() {
            assertEquals(Color(0xFFF5F8F7), scheme.background)
            assertEquals(Color(0xFFB3261E), scheme.error)
            assertEquals(Color(0xFFFCEBEA), scheme.errorContainer)
        }
    }
}
