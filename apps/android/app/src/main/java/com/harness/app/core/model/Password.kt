package com.harness.app.core.model

/**
 * A new password that passed the sign-up rule. Used by sign up only: log in sends the typed `String` as is (D51).
 * Never trimmed. Lengths count UTF-16 code units, like the API (JS string length).
 */
@JvmInline
internal value class Password private constructor(val value: String) {

    /** Never prints the value, so a log or a crash report cannot leak it. */
    override fun toString(): String = "Password(redacted)"

    companion object {
        /** The sign-up rule, in one place (D51). */
        const val MINIMUM_LENGTH = 8
        const val MAXIMUM_LENGTH = 128

        /** Sign up: [MINIMUM_LENGTH] to [MAXIMUM_LENGTH] characters, else `null`. */
        fun new(input: String): Password? =
            if (input.length in MINIMUM_LENGTH..MAXIMUM_LENGTH) Password(input) else null
    }
}
