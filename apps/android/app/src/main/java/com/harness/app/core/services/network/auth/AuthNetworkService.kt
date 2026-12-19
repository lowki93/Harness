package com.harness.app.core.services.network.auth

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.PendingSecondFactor
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toAuthError
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** What sign up and log in answered: a session, a verification token, or a second-factor token (D14, D24, D30). */
internal sealed interface AuthNetworkResult {
    data class SignedIn(val session: Session) : AuthNetworkResult
    data class VerificationRequired(val verification: PendingVerification) : AuthNetworkResult
    data class SecondFactorRequired(val step: PendingSecondFactor) : AuthNetworkResult
}

/** What the password reset confirmation answered: a session (`200`), or a changed password with none (`204`, a User with two-factor, D27). */
internal sealed interface PasswordResetNetworkResult {
    data class SignedIn(val session: Session) : PasswordResetNetworkResult
    data object PasswordChanged : PasswordResetNetworkResult
}

/** Calls the auth endpoints and throws [AuthError] only: the repository never sees `ApiError` (D56). */
internal interface AuthNetworkService {
    /** Always answers verification required (201): sign-up no longer opens a session (D24). */
    suspend fun signUp(email: Email, password: Password): AuthNetworkResult

    /** `200` is a session, `202` a verification token (unverified user) or a second-factor token (a User with passkeys), both with the right password (D14, D30). */
    suspend fun logIn(email: Email, password: String): AuthNetworkResult
    suspend fun verify(verificationToken: String, code: VerificationCode): Session
    suspend fun resendVerification(verificationToken: String)

    /** `202` for every valid email, known or not (D6): the token of the reset, with the email it was sent for. */
    suspend fun requestPasswordReset(email: Email): PendingPasswordReset

    /** `200` is a session, `204` a changed password with no session. A wrong code is `IncorrectCode` (an unknown token too), an expired or burnt one `CodeExpired`. */
    suspend fun resetPassword(resetToken: String, code: VerificationCode, newPassword: Password): PasswordResetNetworkResult

    /** `204`: a code was emailed to the User of the second-factor step. A throttled step is `TooManyAttempts`. */
    suspend fun sendSecondFactorEmailCode(secondFactorToken: String)

    /** `200` is a session. A wrong code is `IncorrectCode`; an expired step or too many wrong codes `CodeExpired`. */
    suspend fun verifySecondFactorEmailCode(secondFactorToken: String, code: VerificationCode): Session

    /** `200` is a session: the code the passkey page handed back plus the token the app holds (D26). */
    suspend fun exchangeHandoff(secondFactorToken: String, handoffCode: String): Session

    /** `200`: the step is alive (the answer is ignored). An expired step is `CodeExpired`. */
    suspend fun checkSecondFactor(secondFactorToken: String)
    suspend fun logOut()
}

internal class DefaultAuthNetworkService(
    private val apiClient: ApiClient,
    private val json: Json,
) : AuthNetworkService {

    override suspend fun signUp(email: Email, password: Password): AuthNetworkResult =
        AuthNetworkResult.VerificationRequired(decode<VerificationRequiredApiModel>(send(AuthEndpoint.SignUp(email, password)).body).toModel())

    override suspend fun logIn(email: Email, password: String): AuthNetworkResult {
        val response = send(AuthEndpoint.LogIn(email, password))
        return if (response.statusCode == HTTP_ACCEPTED) {
            secondFactorStep(response.body)?.let { AuthNetworkResult.SecondFactorRequired(it) }
                ?: AuthNetworkResult.VerificationRequired(decode<VerificationRequiredApiModel>(response.body).toModel())
        } else {
            AuthNetworkResult.SignedIn(decode<SessionApiModel>(response.body).toModel())
        }
    }

    override suspend fun verify(verificationToken: String, code: VerificationCode): Session =
        decode<SessionApiModel>(send(AuthEndpoint.Verify(verificationToken, code)).body).toModel()

    override suspend fun resendVerification(verificationToken: String) {
        send(AuthEndpoint.ResendVerification(verificationToken))
    }

    override suspend fun requestPasswordReset(email: Email): PendingPasswordReset =
        decode<PasswordResetApiModel>(send(AuthEndpoint.RequestPasswordReset(email)).body).toModel(email.value)

    override suspend fun resetPassword(resetToken: String, code: VerificationCode, newPassword: Password): PasswordResetNetworkResult {
        val response = send(AuthEndpoint.ConfirmPasswordReset(resetToken, code, newPassword))
        return if (response.statusCode == HTTP_NO_CONTENT) {
            PasswordResetNetworkResult.PasswordChanged
        } else {
            PasswordResetNetworkResult.SignedIn(decode<SessionApiModel>(response.body).toModel())
        }
    }

    override suspend fun sendSecondFactorEmailCode(secondFactorToken: String) {
        send(AuthEndpoint.SendSecondFactorEmailCode(secondFactorToken))
    }

    override suspend fun verifySecondFactorEmailCode(secondFactorToken: String, code: VerificationCode): Session =
        decode<SessionApiModel>(send(AuthEndpoint.VerifySecondFactorEmailCode(secondFactorToken, code)).body).toModel()

    override suspend fun exchangeHandoff(secondFactorToken: String, handoffCode: String): Session =
        decode<SessionApiModel>(send(AuthEndpoint.Handoff(secondFactorToken, handoffCode)).body).toModel()

    override suspend fun checkSecondFactor(secondFactorToken: String) {
        send(AuthEndpoint.PasskeyOptions(secondFactorToken))
    }

    override suspend fun logOut() {
        send(AuthEndpoint.LogOut)
    }

    private suspend fun send(endpoint: AuthEndpoint) = try {
        apiClient.sendForResponse(endpoint)
    } catch (error: ApiError) {
        throw error.toAuthError()
    }

    /** The two `202` bodies differ by their key: `secondFactorToken` or `verificationToken`; `null` when it is not the first. */
    private fun secondFactorStep(body: ByteArray): PendingSecondFactor? = try {
        json.decodeFromString<SecondFactorRequiredApiModel>(body.decodeToString()).toModel()
    } catch (error: SerializationException) {
        null
    } catch (error: IllegalArgumentException) {
        null
    }

    private inline fun <reified T> decode(body: ByteArray): T = try {
        json.decodeFromString<T>(body.decodeToString())
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    }
}

private const val HTTP_ACCEPTED = 202
private const val HTTP_NO_CONTENT = 204
