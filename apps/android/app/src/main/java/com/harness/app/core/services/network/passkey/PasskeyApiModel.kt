package com.harness.app.core.services.network.passkey

import com.harness.app.core.model.TwoFactorStatus
import kotlinx.serialization.Serializable

/** One `PasskeyItem` of `GET /v1/passkeys`; only its presence matters here, the web lists and manages them (D18). */
@Serializable
internal data class PasskeyApiModel(val id: String)

/** `PasskeyListResponse`: the app only counts the passkeys. */
@Serializable
internal data class PasskeysApiModel(val passkeys: List<PasskeyApiModel>)

internal fun PasskeysApiModel.toModel(): TwoFactorStatus = TwoFactorStatus(passkeyCount = passkeys.size)
