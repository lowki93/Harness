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

    /// Save is enabled once the profile is loaded and a field differs from it (AC12).
    var canSave: Bool {
        guard let profile, !isSaving else { return false }
        return Self.normalized(username) != (profile.username ?? "") || Self.trimmed(fullName) != (profile.fullName ?? "")
    }

    @ObservationIgnored private var edited: Set<Field> = []

    @ObservationIgnored private let repository: any UserRepository
    @ObservationIgnored private let router: any RouterModel

    init(repository: any UserRepository, router: any RouterModel) {
        self.repository = repository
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
