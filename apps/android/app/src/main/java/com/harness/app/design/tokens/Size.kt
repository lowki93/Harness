package com.harness.app.design.tokens

import androidx.compose.ui.unit.dp

/** Size scale of the design system: component-agnostic values, meaning is read at the call site. */
internal object Size {
    val Xxxs = 8.dp
    val Xxs = 16.dp
    val Xs = 20.dp
    val Sm = 32.dp
    val Md = 40.dp
    val Lg = 44.dp
    val Xl = 48.dp
    val Xxl = 52.dp
    val Xxxl = 56.dp
    val Xxxxl = 72.dp
    val Xxxxxl = 88.dp

    /** Height of a CodeField box (width is [Xl]); a named size outside the value-only scale (D32). */
    val CodeBox = 56.dp
}
