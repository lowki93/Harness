package com.harness.app.app

import com.harness.app.app.auth.AuthLink
import com.harness.app.app.main.AppLink
import java.net.URI
import java.net.URISyntaxException

/**
 * An incoming link, typed like the routes (D26): the flow it belongs to, then the link itself.
 * Only [Link] travels once the URL is parsed.
 */
internal sealed interface Link {
    data class Auth(val link: AuthLink) : Link
    data class App(val link: AppLink) : Link

    companion object {
        private val codePattern = Regex("[0-9]{6}")

        /**
         * `/code-link/(verify|reset|email-change)` with exactly six digits in the fragment, anything else `null` (AC7, D10).
         * Pure Kotlin on [URI], so it runs in unit tests (D28).
         */
        fun parse(url: String?): Link? {
            if (url == null) return null
            val uri = try {
                URI(url)
            } catch (error: URISyntaxException) {
                return null
            }
            val code = uri.fragment?.takeIf { codePattern.matches(it) } ?: return null
            return when (uri.path) {
                "/code-link/verify" -> Auth(AuthLink.VerifyEmail(code))
                "/code-link/reset" -> Auth(AuthLink.ResetPassword(code))
                "/code-link/email-change" -> App(AppLink.ConfirmEmail(code))
                else -> null
            }
        }
    }
}
