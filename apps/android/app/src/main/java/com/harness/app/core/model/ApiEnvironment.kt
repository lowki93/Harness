package com.harness.app.core.model

import com.harness.app.BuildConfig

/** The API a build talks to. Only debug builds can switch (D9); release builds always use [Staging]. */
internal enum class ApiEnvironment(val label: String, val baseUrl: String) {
    /** The developer's tunnel to a local API. */
    Dev("Dev", BuildConfig.DEV_API_BASE_URL),
    Staging("Staging", BuildConfig.STAGING_API_BASE_URL),
    ;

    /**
     * The web app's origin, where the passkey page of the second factor lives (D26): the API host without its `/api` prefix.
     * Staging serves the web at the root and the API under `/api`; the dev tunnel serves both from one origin.
     */
    val webUrl: String get() = baseUrl.removeSuffix("/api")
}
