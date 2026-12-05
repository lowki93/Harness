import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class DeleteUserViewModel {
    var currentPassword = "" {
        didSet {
            if currentPassword != oldValue { currentPasswordError = nil }
        }
    }
    /// The server refused the current password, shown under the field.
    private(set) var currentPasswordError: AuthError?
    /// Everything else (too many attempts, network), shown in the banner above the button.
    private(set) var error: AuthError?
    private(set) var isSubmitting = false

    var canSubmit: Bool { !isSubmitting && !currentPassword.isEmpty }

    @ObservationIgnored private let repository: any UserRepository
    @ObservationIgnored private let router: any RouterModel

    init(repository: any UserRepository, router: any RouterModel) {
        self.repository = repository
        self.router = router
    }

    func cancel() {
        router.pop()
    }

    /// On success the repository clears the session, and the session state swaps the root back to Log in (D59).
    func submit() async {
        guard canSubmit else { return }
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await repository.deleteUser(currentPassword: currentPassword)
        } catch {
            show(error)
        }
    }
}

private extension DeleteUserViewModel {
    func show(_ error: AuthError) {
        switch error {
        case .incorrectPassword: currentPasswordError = error
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
        default: self.error = error
        }
    }
}
