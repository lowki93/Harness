package com.harness.app.core.services.network

import kotlinx.serialization.Serializable

/** Error body returned by the API on non-2xx answers (D28). */
@Serializable
internal data class ErrorApiModel(val code: String)
