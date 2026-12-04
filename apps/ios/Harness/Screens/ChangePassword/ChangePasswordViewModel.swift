import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class ChangePasswordViewModel {
    enum Field: Hashable, CaseIterable { case currentPassword, newPassword, confirmation }

    var currentPassword = "" {
        didSet { valueDidChange(.currentPassword, from: oldValue, to: currentPassword) }
    }
    var newPassword = "" {
        didSet { valueDidChange(.newPassword, from: oldValue, to: newPassword) }
    }
    var confirmation = "" {
        didSet { valueDidChange(.confirmation, from: oldValue, to: confirmation) }
    }
    /// The server refused the current password, shown under that field.
    private(set) var currentPasswordError: AuthError?
    private(set) var newPasswordError: CredentialsError?
    private(set) var confirmationError: CredentialsError?
    /// Everything else (too many attempts, network), shown in the banner above the button.
    private(set) var error: AuthError?
    private(set) var isSubmitting = false

    var canSubmit: Bool { !isSubmitting && Field.allCases.allSatisfy { validationError(for: $0) == nil } }

    @ObservationIgnored private var edited: Set<Field> = []

    @ObservationIgnored private let repository: any UserRepository
    @ObservationIgnored private let router: any RouterModel

    init(repository: any UserRepository, router: any RouterModel) {
        self.repository = repository
        self.router = router
    }

    /// An edited field shows its error once the user leaves it; leaving the new password also refreshes an edited confirmation (D12).
    func fieldDidLoseFocus(_ field: Field) {
        if edited.contains(field) {
            setError(validationError(for: field), for: field)
        }
        if field == .newPassword, edited.contains(.confirmation) {
            confirmationError = validationError(for: .confirmation)
        }
    }

    func cancel() {
        router.pop()
    }

    func submit() async {
        guard !isSubmitting else { return }
        edited.formUnion(Field.allCases)
        newPasswordError = validationError(for: .newPassword)
        confirmationError = validationError(for: .confirmation)
        error = nil
        let validNewPassword = Password(new: newPassword)
        guard let validNewPassword, confirmationError == nil, !currentPassword.isEmpty else { return }

        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await repository.changePassword(currentPassword: currentPassword, newPassword: validNewPassword)
            // The signed-in screen reads the "Password changed" status when it shows again.
            router.popToRoot()
        } catch {
            show(error)
        }
    }
}

private extension ChangePasswordViewModel {
    func show(_ error: AuthError) {
        switch error {
        case .incorrectPassword: currentPasswordError = error
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
        default: self.error = error
        }
    }

    func valueDidChange(_ field: Field, from oldValue: String, to value: String) {
        guard value != oldValue else { return }
        edited.insert(field)
        if field == .currentPassword { currentPasswordError = nil }
        // A shown error goes as soon as the value is valid; it is never added while typing.
        if error(for: field) != nil, validationError(for: field) == nil {
            setError(nil, for: field)
        }
    }

    func validationError(for field: Field) -> CredentialsError? {
        switch field {
        case .currentPassword: currentPassword.isEmpty ? .missingPassword : nil
        case .newPassword: Password(new: newPassword) == nil ? .invalidPassword : nil
        case .confirmation: newPassword == confirmation ? nil : .passwordsDiffer
        }
    }

    func error(for field: Field) -> CredentialsError? {
        switch field {
        case .currentPassword: nil
        case .newPassword: newPasswordError
        case .confirmation: confirmationError
        }
    }

    func setError(_ error: CredentialsError?, for field: Field) {
        switch field {
        case .currentPassword: break
        case .newPassword: newPasswordError = error
        case .confirmation: confirmationError = error
        }
    }
}
