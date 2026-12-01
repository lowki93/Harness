package com.harness.app.core.services.network

/** Failures of the request layer. Decoding errors belong to the network services, not here. */
internal sealed class ApiError(message: String, cause: Throwable? = null) : Exception(message, cause) {
    data object InvalidUrl : ApiError("Invalid URL")

    /** A non-2xx answer; [errorCode] is the `code` decoded from the error body, `null` when the body has none (D28). */
    data class HttpStatus(val code: Int, val errorCode: String? = null) : ApiError("HTTP status $code")

    class Transport(cause: Throwable) : ApiError("Transport failure", cause)
}
