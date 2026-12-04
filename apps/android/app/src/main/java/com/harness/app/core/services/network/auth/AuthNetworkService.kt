package com.harness.app.core.services.network.auth

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toAuthError
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** What sign up and log in answered: a session, or a verification token (D24, D30). */
internal sealed interface AuthNetworkResult {
    data class SignedIn(val session: Session) : AuthNetworkResult
    data class VerificationRequired(val verification: PendingVerification) : AuthNetworkResult
}

/** Calls the auth endpoints and throws [AuthError] only: the repository never sees `ApiError` (D56). */
internal interface AuthNetworkService {
    /** Always answers verification required (201): sign-up no longer opens a session (D24). */
    suspend fun signUp(email: Email, password: Password): AuthNetworkResult

    /** `200` is a session, `202` an unverified user with the right password (D30). */
    suspend fun logIn(email: Email, password: String): AuthNetworkResult
    suspend fun verify(verificationToken: String, code: VerificationCode): Session
    suspend fun resendVerification(verificationToken: String)

    /** `202` for every valid email, known or not (D6): the token of the reset, with the email it was sent for. */
    suspend fun requestPasswordReset(email: Email): PendingPasswordReset

    /** `200` is a session. A wrong code is `IncorrectCode` (an unknown token too), an expired or burnt one `CodeExpired`. */
    suspend fun resetPassword(resetToken: String, code: VerificationCode, newPassword: Password): Session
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
            AuthNetworkResult.VerificationRequired(decode<VerificationRequiredApiModel>(response.body).toModel())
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

    override suspend fun resetPassword(resetToken: String, code: VerificationCode, newPassword: Password): Session =
        decode<SessionApiModel>(send(AuthEndpoint.ConfirmPasswordReset(resetToken, code, newPassword)).body).toModel()

    override suspend fun logOut() {
        send(AuthEndpoint.LogOut)
    }

    private suspend fun send(endpoint: AuthEndpoint) = try {
        apiClient.sendForResponse(endpoint)
    } catch (error: ApiError) {
        throw error.toAuthError()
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
