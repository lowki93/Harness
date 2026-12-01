package com.harness.app.core.services.network.user

import com.harness.app.core.model.User
import kotlinx.serialization.Serializable

/** `MeResponse` of `GET /v1/users/me`. */
@Serializable
internal data class UserApiModel(val email: String)

internal fun UserApiModel.toModel(): User = User(email = email)
