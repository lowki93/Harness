package com.harness.app.core.services.network.session

import com.harness.app.core.model.Device
import java.time.Instant
import kotlinx.serialization.Serializable

/** One entry of `SessionsResponse.sessions` of `GET /v1/sessions`. */
@Serializable
internal data class SessionApiModel(
    val id: String,
    val label: String?,
    val signedInAt: String,
    val lastActiveAt: String,
    val current: Boolean,
)

/** Throws `DateTimeParseException` on a date that is not ISO 8601; the network service maps it to an unexpected error. */
internal fun SessionApiModel.toModel(): Device = Device(
    id = id,
    label = label,
    signedInAt = Instant.parse(signedInAt),
    lastActiveAt = Instant.parse(lastActiveAt),
    isCurrent = current,
)

/** `GET /v1/sessions`, current device first. */
@Serializable
internal data class SessionsApiModel(val sessions: List<SessionApiModel>)
