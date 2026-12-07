import SwiftUI

struct DeleteUserScreen: View {
    @State var viewModel: DeleteUserViewModel
    private let formatter = AuthErrorFormatter()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                Text("Deleting your account is permanent and cannot be undone. Your account and everything attached to it are erased at once.")
                    .font(.bodyText)
                    .foregroundStyle(.textSecondary)

                VStack(alignment: .leading, spacing: .xxs) {
                    LabeledField(title: "Current password") {
                        PasswordField(
                            title: "Current password",
                            text: $viewModel.currentPassword,
                            contentType: .password,
                            isInvalid: viewModel.currentPasswordError != nil,
                            isFocused: false
                        )
                        .onSubmit(submit)
                    }
                    if let error = viewModel.currentPasswordError {
                        FieldError(message: formatter.string(for: error, context: .deleteUser))
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .deleteUser))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                VStack(spacing: .md) {
                    Button(action: submit) {
                        HStack(spacing: .xs) {
                            Text("Delete account")
                            if viewModel.isSubmitting {
                                ProgressView()
                            }
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.danger)
                    .disabled(!viewModel.canSubmit)
                }
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationTitle("Delete account")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(viewModel.isSubmitting)
        .toolbarBackground(.hidden, for: .navigationBar)
        .onChange(of: fieldAnnouncement) { _, announcement in
            if let announcement {
                AccessibilityNotification.Announcement(announcement).post()
            }
        }
    }
}

private extension DeleteUserScreen {
    /// The field error, read out to VoiceOver when it appears; the banner announces itself.
    var fieldAnnouncement: String? {
        viewModel.currentPasswordError.map { formatter.string(for: $0, context: .deleteUser) }
    }

    func submit() {
        Task { await viewModel.submit() }
    }
}
