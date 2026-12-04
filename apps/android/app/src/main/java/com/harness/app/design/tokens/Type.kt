package com.harness.app.design.tokens

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** System sans and system mono only, no downloaded fonts. */
internal val HarnessTypography = Typography(
    // Title 28 / 600
    headlineMedium = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold),
    // Headline 17 / 600
    titleMedium = TextStyle(fontSize = 17.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold),
    // Body 16: text, field values
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    // Label 13: field labels, hints, errors, links
    bodySmall = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
    labelMedium = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
    labelSmall = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
    // Buttons: Body 16, semibold as in the mockup
    labelLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold),
)

/** Mono 15: email, details, status. */
internal val MonoTextStyle = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 15.sp, lineHeight = 22.sp)

/** Monogram glyph in the brand header tile: mono 17 semibold. */
internal val MonogramHeaderTextStyle = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)

/** Monogram glyph in the startup tile: mono 38 semibold. */
internal val MonogramStartupTextStyle = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 38.sp, fontWeight = FontWeight.SemiBold)

/** Code 24: the digits of a verification code in CodeField. */
internal val CodeTextStyle = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 24.sp, lineHeight = 32.sp)
