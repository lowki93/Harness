package com.harness.app.core.model

/**
 * A valid username: trimmed, lower-cased, 3 to 20 characters of `a-z`, `0-9`, `-` and `_`. Same rule as the API (D8),
 * which keeps its own validation and also refuses reserved names (D11). Only [parse] builds one.
 */
@JvmInline
internal value class Username private constructor(val value: String) {

    companion object {
        const val MINIMUM_LENGTH = 3
        const val MAXIMUM_LENGTH = 20

        private val shape = Regex("[a-z0-9_-]{$MINIMUM_LENGTH,$MAXIMUM_LENGTH}")

        /** `null` when [input], once trimmed and lower-cased, breaks the rule. A blank input is the caller's "clear". */
        fun parse(input: String): Username? {
            val value = input.trim().lowercase()
            return if (shape.matches(value)) Username(value) else null
        }
    }
}
