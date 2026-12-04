package com.harness.app.core.model

/**
 * A verification code: exactly [LENGTH] ASCII digits. Only [parse] builds one, so an invalid code cannot exist.
 * It is a secret until verified, so it never prints its digits.
 */
@JvmInline
internal value class VerificationCode private constructor(val value: String) {

    override fun toString(): String = "VerificationCode(redacted)"

    companion object {
        const val LENGTH = 6

        /** `null` unless [input] is exactly [LENGTH] digits. */
        fun parse(input: String): VerificationCode? =
            if (input.length == LENGTH && input.all { it in '0'..'9' }) VerificationCode(input) else null

        /** What the field keeps of typed, pasted or autofilled text: its digits, at most [LENGTH] (D18). */
        fun sanitize(input: String): String = input.filter { it in '0'..'9' }.take(LENGTH)
    }
}
