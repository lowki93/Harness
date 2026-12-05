package com.harness.app.core.model

import com.harness.app.BuildConfig

/** The API a build talks to. Only debug builds can switch (D9); release builds always use [Staging]. */
internal enum class ApiEnvironment(val label: String, val baseUrl: String) {
    /** The developer's tunnel to a local API. */
    Dev("Dev", BuildConfig.DEV_API_BASE_URL),
    Staging("Staging", BuildConfig.STAGING_API_BASE_URL),
}
