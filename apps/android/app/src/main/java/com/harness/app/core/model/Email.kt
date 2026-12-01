package com.harness.app.core.model

/**
 * A valid email address: trimmed, lower-cased, at most [MAXIMUM_LENGTH] UTF-16 code units, shaped `local@domain.tld`.
 * Same shape as the API's sign-up rule (zod 4 `email`, ASCII only); the API keeps its own validation (D51).
 * Only [parse] builds one, so an invalid email cannot exist.
 */
@JvmInline
internal value class Email private constructor(val value: String) {

    companion object {
        const val MAXIMUM_LENGTH = 254

        private val shape = Regex(
            """(?:[a-z0-9_'+\-]+\.)*[a-z0-9_'+\-]*[a-z0-9_+\-]@(?:[a-z0-9][a-z0-9\-]*\.)+[a-z]{2,}""",
        )

        /** `null` when [input], once trimmed and lower-cased, is not a valid email. */
        fun parse(input: String): Email? {
            val value = input.trim().lowercase()
            if (value.length > MAXIMUM_LENGTH || !shape.matches(value)) return null
            return Email(value)
        }
    }
}
