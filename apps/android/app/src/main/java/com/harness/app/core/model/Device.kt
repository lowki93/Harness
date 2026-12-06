package com.harness.app.core.model

import java.time.Instant

/**
 * One signed-in device (a User session). [label] is derived by the API from the User-Agent and is `null` when it
 * could not be (shown as "Unknown device"); [isCurrent] marks the device making the request.
 */
internal data class Device(
    val id: String,
    val label: String?,
    val signedInAt: Instant,
    val lastActiveAt: Instant,
    val isCurrent: Boolean,
)
