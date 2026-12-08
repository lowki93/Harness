package com.harness.app.screens.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.Username
import com.harness.app.core.repository.UserRepository
import com.harness.app.core.services.image.AvatarImageProcessor
import com.harness.app.core.services.image.PickedPhoto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** What the photo is doing, announced to screen readers (AC32). `null` means idle. */
internal enum class PhotoStatus {
    /** Picked photo being prepared and uploaded: the avatar shows a spinner and keeps the old photo (AC18). */
    Uploading,
    Removing,
    Updated,
    Removed,
}

/**
 * The Profile form (D12). [profile] is the last saved profile: it feeds the avatar and the "changed" check.
 * A blank field clears the value (AC6, AC10), so only a non-blank one is checked against its rule.
 */
internal data class ProfileUiState(
    val profile: Profile? = null,
    val username: String = "",
    val fullName: String = "",
    val isLoading: Boolean = true,
    val usernameError: CredentialsError? = null,
    val fullNameError: CredentialsError? = null,
    /** The server refused the username as taken or reserved; shown under that field until it is edited (AC2, AC4). */
    val isUsernameTaken: Boolean = false,
    /** Any other failure, shown in the banner. */
    val error: AuthError? = null,
    val photoStatus: PhotoStatus? = null,
    /** Why the last photo action failed; the old avatar stays (AC19). Shown under the photo actions. */
    val photoError: AuthError? = null,
    val isRemoveConfirmationShown: Boolean = false,
    val isSubmitting: Boolean = false,
    internal val edited: Set<ProfileViewModel.Field> = emptySet(),
) {
    private val usernameRule: CredentialsError?
        get() = if (username.isNotBlank() && Username.parse(username) == null) CredentialsError.InvalidUsername else null
    private val fullNameRule: CredentialsError?
        get() = if (fullName.isNotBlank() && FullName.parse(fullName) == null) CredentialsError.InvalidFullName else null

    /** Something differs from what is saved, compared the way the API normalises it (AC7, AC12). */
    private val hasChanged: Boolean
        get() = profile != null &&
            (username.trim().lowercase() != profile.username.orEmpty() || fullName.trim() != profile.fullName.orEmpty())

    val isPhotoBusy: Boolean get() = photoStatus == PhotoStatus.Uploading || photoStatus == PhotoStatus.Removing

    val hasPhoto: Boolean get() = profile?.avatarUrl != null

    /** A photo too large or undecodable is the same photo again: retrying cannot help, picking another can. */
    val canRetryPhoto: Boolean get() = photoError != null && photoError != AuthError.UnsupportedPhoto

    val canSave: Boolean get() = !isLoading && !isSubmitting && !isPhotoBusy && hasChanged

    private fun rule(field: ProfileViewModel.Field): CredentialsError? = when (field) {
        ProfileViewModel.Field.Username -> usernameRule
        ProfileViewModel.Field.FullName -> fullNameRule
    }

    private fun withError(field: ProfileViewModel.Field, error: CredentialsError?): ProfileUiState = when (field) {
        ProfileViewModel.Field.Username -> copy(usernameError = error)
        ProfileViewModel.Field.FullName -> copy(fullNameError = error)
    }

    /** Applies a changed [field]: it becomes edited, and a shown error goes away once the value is valid (ADR-0020). */
    internal fun changed(field: ProfileViewModel.Field, next: ProfileUiState): ProfileUiState {
        val updated = next.copy(edited = edited + field)
        return if (updated.rule(field) == null) updated.withError(field, null) else updated
    }

    internal fun blurred(field: ProfileViewModel.Field): ProfileUiState =
        if (field in edited) withError(field, rule(field)) else this

    internal fun withAllErrors(): ProfileUiState = copy(
        usernameError = usernameRule,
        fullNameError = fullNameRule,
        edited = ProfileViewModel.Field.entries.toSet(),
    )

    /** [stored] becomes the saved profile; a field the user has not edited shows its value, an edited one keeps the input. */
    internal fun applying(stored: Profile): ProfileUiState = copy(
        profile = stored,
        username = if (ProfileViewModel.Field.Username in edited) username else stored.username.orEmpty(),
        fullName = if (ProfileViewModel.Field.FullName in edited) fullName else stored.fullName.orEmpty(),
    )

    internal val isValid: Boolean get() = usernameRule == null && fullNameRule == null
}

internal class ProfileViewModel(
    private val repository: UserRepository,
    private val imageProcessor: AvatarImageProcessor,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    enum class Field { Username, FullName }

    private val mutableState = MutableStateFlow(ProfileUiState())
    val state: StateFlow<ProfileUiState> = mutableState.asStateFlow()

    init {
        // A change from another device or a stream event: untouched fields follow it, edited ones are kept (D9, AC4, AC5).
        viewModelScope.launch {
            repository.profileStates().collect { stored -> if (stored != null) mutableState.update { it.applying(stored) } }
        }
        viewModelScope.launch {
            try {
                repository.profile()
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isLoading = false) }
            }
        }
    }

    fun onUsernameChange(value: String) =
        mutableState.update { it.changed(Field.Username, it.copy(username = value, isUsernameTaken = false)) }

    fun onFullNameChange(value: String) = mutableState.update { it.changed(Field.FullName, it.copy(fullName = value)) }

    /** Called when [field] goes from focused to unfocused. */
    fun onFieldBlur(field: Field) = mutableState.update { it.blurred(field) }

    fun save() {
        val current = mutableState.value
        if (current.isSubmitting || !current.canSave) return
        // Keyboard submit on an invalid form shows every invalid field's error and sends nothing (AC13).
        if (!current.isValid) {
            mutableState.update { it.withAllErrors().copy(error = null) }
            return
        }
        mutableState.update { it.withAllErrors().copy(error = null, isUsernameTaken = false, isSubmitting = true) }
        viewModelScope.launch {
            try {
                repository.updateProfile(Username.parse(current.username), FullName.parse(current.fullName))
                // The Signed-in card reloads the saved profile when it shows again (AC27).
                navigator.pop()
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isSubmitting = false) }
            }
        }
    }

    /** The picker answered; `null` means it was cancelled. The avatar changes only after the API confirmed the upload (AC15, D13). */
    fun onPhotoPicked(photo: PickedPhoto?) {
        if (photo == null) return
        var jpeg: ByteArray? = null
        // A retry runs this again with the bytes already prepared.
        startPhotoAction(PhotoStatus.Uploading, PhotoStatus.Updated) {
            repository.uploadAvatar(jpeg ?: imageProcessor.prepare(photo).also { jpeg = it })
        }
    }

    /** Asks "Remove photo?" first (AC21); nothing to remove or a photo action running does nothing. */
    fun onRemovePhotoClick() {
        val current = mutableState.value
        if (current.hasPhoto && !current.isPhotoBusy) mutableState.update { it.copy(isRemoveConfirmationShown = true) }
    }

    fun onRemovePhotoDismissed() = mutableState.update { it.copy(isRemoveConfirmationShown = false) }

    fun onRemovePhotoConfirmed() {
        mutableState.update { it.copy(isRemoveConfirmationShown = false) }
        startPhotoAction(PhotoStatus.Removing, PhotoStatus.Removed) {
            repository.removeAvatar()
            val current = mutableState.value.profile ?: throw AuthError.Unexpected
            current.copy(avatarUrl = null)
        }
    }

    /** Runs the failed photo action again (AC19). */
    fun retryPhoto() {
        val attempt = lastPhotoAttempt ?: return
        if (mutableState.value.canRetryPhoto) startPhotoAction(attempt.working, attempt.done, attempt.run)
    }

    fun back() = navigator.pop()

    private class PhotoAttempt(val working: PhotoStatus, val done: PhotoStatus, val run: suspend () -> Profile)

    private var lastPhotoAttempt: PhotoAttempt? = null

    private fun startPhotoAction(working: PhotoStatus, done: PhotoStatus, run: suspend () -> Profile) {
        if (mutableState.value.isPhotoBusy) return
        lastPhotoAttempt = PhotoAttempt(working, done, run)
        mutableState.update { it.copy(photoStatus = working, photoError = null) }
        viewModelScope.launch {
            try {
                val profile = run()
                mutableState.update { it.copy(profile = profile, photoStatus = done) }
            } catch (error: AuthError) {
                // The repository ended the session: the root swaps back to Log in, so there is nothing to show (D16, D19).
                val ended = error == AuthError.SessionExpired || error == AuthError.SignedOut
                mutableState.update { it.copy(photoStatus = null, photoError = if (ended) null else error) }
            }
        }
    }

    private fun fail(error: AuthError) {
        when (error) {
            AuthError.UsernameTaken -> mutableState.update { it.copy(isUsernameTaken = true) }
            // The repository ended the session: the session state swaps the root back to Log in (D16, D19).
            AuthError.SessionExpired, AuthError.SignedOut -> Unit
            else -> mutableState.update { it.copy(error = error) }
        }
    }
}
