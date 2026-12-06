package com.harness.app.core.model

/** A valid full name: trimmed, 1 to 50 Unicode code points, any script (D9). Only [parse] builds one. */
@JvmInline
internal value class FullName private constructor(val value: String) {

    companion object {
        const val MAXIMUM_LENGTH = 50

        /** `null` when [input], once trimmed, is empty or longer than [MAXIMUM_LENGTH] code points. */
        fun parse(input: String): FullName? {
            val value = input.trim()
            if (value.isEmpty() || value.codePointCount(0, value.length) > MAXIMUM_LENGTH) return null
            return FullName(value)
        }
    }
}
