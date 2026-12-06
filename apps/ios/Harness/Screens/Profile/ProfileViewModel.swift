import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class ProfileViewModel {
    enum Field: Hashable, CaseIterable { case username, fullName }

    var username = "" {
        didSet { usernameDidChange(from: oldValue) }
    }
    var fullName = "" {
        didSet { fullNameDidChange(from: oldValue) }
    }
    /// The profile the form was prefilled from, then the last saved one; `nil` until it loads.
    private(set) var profile: Profile?
    /// The typed username breaks the rule, found on the device (ADR-0020).
    private(set) var usernameError: CredentialsError?
    /// The typed full name is over the limit, found on the device.
    private(set) var fullNameError: CredentialsError?
    /// The server refused the username: held by someone else or reserved. Shown under the username field.
    private(set) var usernameRequestError: AuthError?
    /// Everything else (network, server), shown in the banner above the button.
    private(set) var error: AuthError?
    private(set) var isSaving = false

    /// Where the photo actions stand. The photo has its own status: its failures never show in the form banner.
    enum PhotoStatus: Equatable {
        case idle
        case uploading
        case removing
        case uploaded
        case removed
        case failed(AuthError)
    }

    private(set) var photoStatus: PhotoStatus = .idle
    /// Bound to the "Remove photo?" confirmation dialog (D16).
    var isConfirmingPhotoRemoval = false

    /// A photo is on its way or being removed: the photo actions are unavailable (AC18).
    var isPhotoBusy: Bool {
        photoStatus == .uploading || photoStatus == .removing
    }

    var canRemovePhoto: Bool {
        profile?.avatarURL != nil && !isPhotoBusy
    }

    /// Only a photo that was read can be sent again; a photo that could not be read needs a new pick.
    var canRetryPhoto: Bool {
        guard case .failed = photoStatus else { return false }
        return pendingPhoto != nil
    }

    /// Save is enabled once the profile is loaded and a field differs from it (AC12).
    var canSave: Bool {
        guard let profile, !isSaving else { return false }
        return Self.normalized(username) != (profile.username ?? "") || Self.trimmed(fullName) != (profile.fullName ?? "")
    }

    @ObservationIgnored private var edited: Set<Field> = []
    /// The resized JPEG of the last pick, kept so a failed upload is retried without picking again.
    @ObservationIgnored private var pendingPhoto: Data?

    @ObservationIgnored private let repository: any UserRepository
    @ObservationIgnored private let imageProcessor: any AvatarImageProcessor
    @ObservationIgnored private let uploadService: any AvatarUploadService
    @ObservationIgnored private let router: any RouterModel

    init(
        repository: any UserRepository,
        imageProcessor: any AvatarImageProcessor,
        uploadService: any AvatarUploadService,
        router: any RouterModel
    ) {
        self.repository = repository
        self.imageProcessor = imageProcessor
        self.uploadService = uploadService
        self.router = router
    }

    /// Prefills the form from the API (AC11).
    func load() async {
        do {
            let loaded = try await repository.profile()
            profile = loaded
            // Prefilling is not an edit: set the fields without touching errors or the edited set.
            username = loaded.username ?? ""
            fullName = loaded.fullName ?? ""
            edited = []
        } catch {
            show(error)
        }
    }

    /// An edited field shows its error once the user leaves it (ADR-0020).
    func fieldDidLoseFocus(_ field: Field) {
        guard edited.contains(field) else { return }
        switch field {
        case .username: usernameError = usernameValidation
        case .fullName: fullNameError = fullNameValidation
        }
    }

    /// Resizes the picked photo, then uploads it. `nil` is a pick that could not be loaded (AC15, AC16).
    func changePhoto(from data: Data?) async {
        guard !isPhotoBusy else { return }
        pendingPhoto = nil
        guard let data else {
            photoStatus = .failed(.invalidInput)
            return
        }
        photoStatus = .uploading
        do {
            pendingPhoto = try await imageProcessor.jpegData(from: data)
        } catch {
            photoStatus = .failed(.invalidInput)
            return
        }
        await uploadPendingPhoto()
    }

    /// Sends the last photo again after a failure (AC19).
    func retryPhoto() async {
        guard canRetryPhoto, !isPhotoBusy else { return }
        await uploadPendingPhoto()
    }

    func askToRemovePhoto() {
        guard canRemovePhoto else { return }
        isConfirmingPhotoRemoval = true
    }

    func removePhoto() async {
        guard canRemovePhoto, let profile else { return }
        photoStatus = .removing
        do {
            try await repository.removeAvatar()
            self.profile = Profile(email: profile.email, username: profile.username, fullName: profile.fullName, avatarURL: nil)
            pendingPhoto = nil
            photoStatus = .removed
        } catch {
            finishPhoto(with: error)
        }
    }

    func cancel() {
        router.pop()
    }

    func save() async {
        guard !isSaving, canSave else { return }
        edited = Set(Field.allCases)
        usernameError = usernameValidation
        fullNameError = fullNameValidation
        error = nil
        guard usernameError == nil, fullNameError == nil else { return }

        isSaving = true
        defer { isSaving = false }
        do {
            profile = try await repository.updateProfile(username: Username(username), fullName: FullName(fullName))
            router.pop()
        } catch {
            show(error)
        }
    }
}

private extension ProfileViewModel {
    static func trimmed(_ text: String) -> String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func normalized(_ text: String) -> String {
        trimmed(text).lowercased()
    }

    /// An empty field is valid: it clears the value (AC6, AC10).
    var usernameValidation: CredentialsError? {
        Self.trimmed(username).isEmpty || Username(username) != nil ? nil : .invalidUsername
    }

    var fullNameValidation: CredentialsError? {
        Self.trimmed(fullName).isEmpty || FullName(fullName) != nil ? nil : .invalidFullName
    }

    /// Presign, PUT without the token, confirm. The avatar switches only once the confirm succeeds (D13).
    func uploadPendingPhoto() async {
        guard let photo = pendingPhoto else { return }
        photoStatus = .uploading
        do {
            let target = try await repository.requestAvatarUpload(contentLength: photo.count)
            try await uploadService.upload(photo, to: target.uploadURL, contentType: "image/jpeg")
            profile = try await repository.confirmAvatar(key: target.key)
            photoStatus = .uploaded
        } catch {
            finishPhoto(with: error)
        }
    }

    /// A rejected session is ended by the repository and the root swaps: nothing to show.
    func finishPhoto(with error: AuthError) {
        switch error {
        case .sessionExpired, .signedOut: photoStatus = .idle
        default: photoStatus = .failed(error)
        }
    }

    func show(_ error: AuthError) {
        switch error {
        case .usernameTaken: usernameRequestError = error
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
        default: self.error = error
        }
    }

    func usernameDidChange(from oldValue: String) {
        guard username != oldValue else { return }
        edited.insert(.username)
        usernameRequestError = nil
        // A shown error goes as soon as the value is valid; it is never added while typing.
        if usernameError != nil, usernameValidation == nil { usernameError = nil }
    }

    func fullNameDidChange(from oldValue: String) {
        guard fullName != oldValue else { return }
        edited.insert(.fullName)
        if fullNameError != nil, fullNameValidation == nil { fullNameError = nil }
    }
}
