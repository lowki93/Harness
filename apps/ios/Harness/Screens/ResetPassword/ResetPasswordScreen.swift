import SwiftUI

struct ResetPasswordScreen: View {
    @State var viewModel: ResetPasswordViewModel
    private let formatter = AuthErrorFormatter()
    private let countdownFormatter = CountdownFormatter()
    @FocusState private var isPasswordFocused: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                VStack(alignment: .leading, spacing: .xxs) {
                    ScreenTitle("Choose a new password")
                    // Same text whether or not the account exists (D6): the email is shown verbatim.
                    Text("If an account exists for \(viewModel.email), we sent a code to it.")
                        .font(.bodyText)
                        .foregroundStyle(.textSecondary)
                }
                .accessibilityElement(children: .combine)

                VStack(alignment: .leading, spacing: .xs) {
                    CodeField(title: "Verification code", text: $viewModel.code, isInvalid: viewModel.codeError != nil)
                        .disabled(viewModel.isSending)
                    if let error = viewModel.codeError {
                        FieldError(message: formatter.string(for: error, context: .resetPassword))
                    } else {
                        FieldHint(text: "Valid for 15 minutes")
                    }
                }

                VStack(alignment: .leading, spacing: .xxs) {
                    LabeledField(title: "New password") {
                        PasswordField(
                            title: "New password",
                            text: $viewModel.newPassword,
                            contentType: .newPassword,
                            isInvalid: viewModel.passwordError != nil,
                            isFocused: isPasswordFocused
                        )
                        .focused($isPasswordFocused)
                        .onSubmit { submit() }
                    }
                    if let error = viewModel.passwordError {
                        FieldError(message: formatter.string(for: error))
                    } else {
                        FieldHint(text: "8 to 128 characters")
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .resetPassword))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                if viewModel.linkNotice {
                    ErrorBanner(message: formatter.string(for: SignOutReason.codeLinkNotUsed))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                VStack(spacing: .md) {
                    Button(action: submit) {
                        HStack(spacing: .xs) {
                            Text("Reset password")
                            if viewModel.isSending {
                                ProgressView()
                                    .tint(.onAccent)
                            }
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.primary)
                    .disabled(!viewModel.canSubmit)

                    Button(action: resend) {
                        Text(resendTitle)
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.secondary)
                    .disabled(!viewModel.canResend)
                }

                AuthFooter(prompt: "Wrong email?", action: "Back to log in", perform: showLogIn)
                    .frame(maxWidth: .infinity)
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbarBackground(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
        .onChange(of: isPasswordFocused) { old, _ in
            if old { viewModel.passwordDidLoseFocus() }
        }
        .onChange(of: viewModel.passwordError) { _, error in
            if let error {
                AccessibilityNotification.Announcement(formatter.string(for: error)).post()
            }
        }
        .onChange(of: viewModel.isCoolingDown) { _, isCoolingDown in
            // Told once when the countdown starts and once when it ends, not every second.
            let message = isCoolingDown
                ? countdownFormatter.string(secondsRemaining: viewModel.resendSecondsRemaining)
                : String(localized: "verify.resendReady")
            AccessibilityNotification.Announcement(message).post()
        }
    }
}

private extension ResetPasswordScreen {
    var resendTitle: String {
        viewModel.isCoolingDown
            ? countdownFormatter.string(secondsRemaining: viewModel.resendSecondsRemaining)
            : String(localized: "Resend code")
    }

    func submit() {
        Task { await viewModel.submit() }
    }

    func resend() {
        Task { await viewModel.resend() }
    }

    func showLogIn() {
        Task { await viewModel.showLogIn() }
    }
}
