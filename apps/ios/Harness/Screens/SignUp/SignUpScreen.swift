import SwiftUI

struct SignUpScreen: View {
    @State var viewModel: SignUpViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: Field?

    private enum Field { case email, password, confirmation }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                BrandHeader(title: "Sign up")

                VStack(alignment: .leading, spacing: Spacing.md) {
                    VStack(alignment: .leading, spacing: Spacing.xxs) {
                        TextField("Email", text: $viewModel.email)
                            .textFieldStyle(.harness(isInvalid: viewModel.emailError != nil))
                            .textContentType(.username)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .submitLabel(.next)
                            .focused($focus, equals: .email)
                            .onSubmit { focus = .password }
                        fieldError(viewModel.emailError)
                    }

                    VStack(alignment: .leading, spacing: Spacing.xxs) {
                        PasswordField(
                            title: "Password",
                            text: $viewModel.password,
                            contentType: .newPassword,
                            submitLabel: .next,
                            isInvalid: viewModel.passwordError != nil
                        )
                        .focused($focus, equals: .password)
                        .onSubmit { focus = .confirmation }
                        if let error = viewModel.passwordError {
                            FieldError(message: formatter.string(for: error))
                        } else {
                            FieldHint(text: "8 to 128 characters")
                        }
                    }

                    VStack(alignment: .leading, spacing: Spacing.xxs) {
                        PasswordField(
                            title: "Confirm password",
                            text: $viewModel.confirmation,
                            contentType: .newPassword,
                            isInvalid: viewModel.confirmationError != nil
                        )
                        .focused($focus, equals: .confirmation)
                        .onSubmit { submit() }
                        fieldError(viewModel.confirmationError)
                    }
                }

                if let error = viewModel.message {
                    ErrorBanner(message: formatter.string(for: error))
                }

                Button(action: submit) {
                    HStack(spacing: Spacing.xs) {
                        Text("Sign up")
                        if viewModel.isSending {
                            ProgressView()
                        }
                    }
                }
                .buttonStyle(.primary)
                .disabled(!viewModel.canSubmit)

                AuthFooter(prompt: "Already have an account?", action: "Log in", perform: viewModel.showLogIn)
            }
            .padding(Spacing.lg)
        }
        .background(Color(.background))
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
        .onChange(of: fieldAnnouncement) { _, announcement in
            if let announcement {
                AccessibilityNotification.Announcement(formatter.string(for: announcement)).post()
            }
        }
    }
}

private extension SignUpScreen {
    /// The first field error on screen, read out to VoiceOver when it appears; the banner announces itself.
    var fieldAnnouncement: SignUpError? {
        viewModel.emailError ?? viewModel.passwordError ?? viewModel.confirmationError
    }

    @ViewBuilder
    func fieldError(_ error: SignUpError?) -> some View {
        if let error {
            FieldError(message: formatter.string(for: error))
        }
    }

    func submit() {
        Task { await viewModel.submit() }
    }
}
