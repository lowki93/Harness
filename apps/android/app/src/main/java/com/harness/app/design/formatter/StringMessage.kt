package com.harness.app.design.formatter

import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource

/** A string resource and its format arguments: what a formatter returns, resolved to text only in Compose. */
internal data class StringMessage(@StringRes val id: Int, val formatArgs: List<Any> = emptyList())

@Composable
internal fun stringResource(message: StringMessage): String = stringResource(message.id, *message.formatArgs.toTypedArray())
