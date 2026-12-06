package com.harness.app.core.model

/** What the Signed-in card and the Profile screen show of the user: every field but [email] is optional (D7, D9). */
internal data class Profile(
    val email: String,
    val username: String? = null,
    val fullName: String? = null,
    val avatarUrl: String? = null,
) {
    /** Avatar fallback: first letters of the first two words of the full name, else of the username, else of the email (D9). */
    val initials: String
        get() {
            val words = fullName?.trim()?.split(Regex("\\s+"))?.filter { it.isNotEmpty() }.orEmpty()
            val letters = when {
                words.isNotEmpty() -> words.take(2).map { it.first() }
                !username.isNullOrEmpty() -> listOf(username.first())
                else -> listOfNotNull(email.firstOrNull())
            }
            return letters.joinToString("").uppercase()
        }
}
