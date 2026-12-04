import SwiftUI

struct ChangePasswordScreen: View {
    @State var viewModel: ChangePasswordViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: ChangePasswordViewModel.Field?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                BrandHeader()
                ScreenTitle("Change password")

                VStack(alignment: .leading, spacing: .md) {
                    VStack(alignment: .leading, spacing: .xxs) {
                        LabeledField(title: "Current password") {
                            PasswordField(
                                title: "Current password",
                                text: $viewModel.currentPassword,
                                contentType: .password,
                                submitLabel: .next,
                                isInvalid: viewModel.currentPasswordError != nil,
                                isFocused: focus == .currentPassword
                            )
                            .focused($focus, equals: .currentPassword)
                            .onSubmit { focus = .newPassword }
                        }
                        if let error = viewModel.currentPasswordError {
                            FieldError(message: formatter.string(for: error, context: .changePassword))
                        }
                    }

                    VStack(alignment: .leading, spacing: .xxs) {
                        LabeledField(title: "New password") {
                            PasswordField(
                                title: "New password",
                                text: $viewModel.newPassword,
                                contentType: .newPassword,
                                submitLabel: .next,
                                isInvalid: viewModel.newPasswordError != nil,
                                isFocused: focus == .newPassword
                            )
                            .focused($focus, equals: .newPassword)
                            .onSubmit { focus = .confirmation }
                        }
                        if let error = viewModel.newPasswordError {
                            FieldError(message: formatter.string(for: error))
                        } else {
                            FieldHint(text: "8 to 128 characters")
                        }
                    }

                    VStack(alignment: .leading, spacing: .xxs) {
                        LabeledField(title: "Confirm new password") {
                            PasswordField(
                                title: "Confirm new password",
                                text: $viewModel.confirmation,
                                contentType: .newPassword,
                                isInvalid: viewModel.confirmationError != nil,
                                isFocused: focus == .confirmation
                            )
                            .focused($focus, equals: .confirmation)
                            .onSubmit { submit() }
                        }
                        if let error = viewModel.confirmationError {
                            FieldError(message: formatter.string(for: error))
                        }
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .changePassword))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                VStack(spacing: .md) {
                    Button(action: submit) {
                        HStack(spacing: .xs) {
                            Text("Change password")
                            if viewModel.isSubmitting {
                                ProgressView()
                                    .tint(.onAccent)
                            }
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.primary)
                    .disabled(!viewModel.canSubmit)

                    Button(action: viewModel.cancel) {
                        Text("Cancel")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.secondary)
                    .disabled(viewModel.isSubmitting)
                }
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbarBackground(.hidden, for: .navigationBar)
        .onChange(of: focus) { old, _ in
            if let old { viewModel.fieldDidLoseFocus(old) }
        }
        .onChange(of: fieldAnnouncement) { _, announcement in
            if let announcement {
                AccessibilityNotification.Announcement(announcement).post()
            }
        }
    }
}

private extension ChangePasswordScreen {
    /// The first field error on screen, read out to VoiceOver when it appears; the banner announces itself.
    var fieldAnnouncement: String? {
        if let error = viewModel.currentPasswordError { return formatter.string(for: error, context: .changePassword) }
        if let error = viewModel.newPasswordError ?? viewModel.confirmationError { return formatter.string(for: error) }
        return nil
    }

    func submit() {
        Task { await viewModel.submit() }
    }
}
