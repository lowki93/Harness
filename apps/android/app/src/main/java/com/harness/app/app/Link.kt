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
        /** The action of the intent a push notification carries; reading it needs no Android class, so it runs in unit tests. */
        const val OPEN_NOTIFICATIONS_ACTION = "com.harness.app.action.OPEN_NOTIFICATIONS"

        private const val APP_SCHEME = "harness"
        private const val HANDOFF_HOST = "second-factor"
        private val codePattern = Regex("[0-9]{6}")

        /** An opaque one-time code of the API: URL-safe characters, at most 128 (the API's limit). */
        private val handoffPattern = Regex("[A-Za-z0-9_-]{1,128}")
        private val pathPattern = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://[^/?#]*(/[^?#]*)")

        /** A push tap opens the Notifications tab (D19); any other action is not a link. */
        fun fromAction(action: String?): Link? = if (action == OPEN_NOTIFICATIONS_ACTION) App(AppLink.OpenNotifications) else null

        /**
         * `/code-link/(verify|reset|email-change)` with exactly six digits in the fragment, `harness://second-factor?code=…` with the passkey
         * handoff code, anything else `null` (AC7, D10).
         * Pure Kotlin on [URI], so it runs in unit tests (D28).
         */
        fun parse(url: String?): Link? {
            if (url == null) return null
            val uri = try {
                URI(url)
            } catch (error: URISyntaxException) {
                return null
            }
            if (uri.scheme == APP_SCHEME) return parseHandoff(uri)
            val code = uri.fragment?.takeIf { codePattern.matches(it) } ?: return null
            return when (uri.path) {
                "/code-link/verify" -> Auth(AuthLink.VerifyEmail(code))
                "/code-link/reset" -> Auth(AuthLink.ResetPassword(code))
                "/code-link/email-change" -> App(AppLink.ConfirmEmail(code))
                else -> null
            }
        }

        /** `harness://second-factor?code=…`, the return of the passkey page (D26); any other URL of the app's scheme is `null`. */
        private fun parseHandoff(uri: URI): Link? {
            if (uri.host != HANDOFF_HOST) return null
            val code = uri.rawQuery?.split('&')?.firstOrNull { it.startsWith("code=") }?.removePrefix("code=")
                ?.takeIf { handoffPattern.matches(it) }
                ?: return null
            return Auth(AuthLink.SecondFactorHandoff(code))
        }

        /**
         * A URL under `/code-link/` that [parse] refused: the flow its path names gets it as malformed, so the code screen
         * stays as it is or the notice shows (AC7, code-review-2). Any other URL is `null`.
         */
        fun malformed(url: String?): Link? {
            val path = url?.let { pathPattern.find(it)?.groupValues?.get(1) } ?: return null
            if (!path.startsWith("/code-link/")) return null
            return when (path) {
                "/code-link/verify" -> Auth(AuthLink.Malformed(AuthLink.Malformed.Flow.VerifyEmail))
                "/code-link/reset" -> Auth(AuthLink.Malformed(AuthLink.Malformed.Flow.ResetPassword))
                "/code-link/email-change" -> App(AppLink.Malformed)
                else -> Auth(AuthLink.Malformed(null))
            }
        }
    }
}
