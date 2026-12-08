import SwiftUI

struct CheckEmailScreen: View {
    @State var viewModel: CheckEmailViewModel
    private let formatter = AuthErrorFormatter()
    private let countdownFormatter = CountdownFormatter()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                VStack(alignment: .leading, spacing: .xxs) {
                    ScreenTitle("Check your email")
                    Text("We sent a 6-digit code to")
                        .font(.bodyText)
                        .foregroundStyle(.textSecondary)
                    Text(verbatim: viewModel.email)
                        .font(.mono)
                        .foregroundStyle(.textPrimary)
                }
                .accessibilityElement(children: .combine)

                VStack(alignment: .leading, spacing: .xs) {
                    CodeField(title: "Verification code", text: $viewModel.code, isInvalid: viewModel.codeError != nil)
                        .disabled(viewModel.isSending)
                    if let error = viewModel.codeError {
                        FieldError(message: formatter.string(for: error, context: .verify))
                    } else {
                        FieldHint(text: "Valid for 15 minutes")
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .verify))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                if viewModel.linkNotice {
                    ErrorBanner(message: formatter.string(for: SignOutReason.codeLinkNotUsed))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                VStack(spacing: .md) {
                    Button(action: verify) {
                        HStack(spacing: .xs) {
                            Text("Verify")
                            if viewModel.isSending {
                                ProgressView()
                                    .tint(.onAccent)
                            }
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.primary)
                    .disabled(!viewModel.canVerify)

                    Button(action: resend) {
                        Text(resendTitle)
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.secondary)
                    .disabled(!viewModel.canResend)
                }

                AuthFooter(prompt: "Wrong email?", action: "Back to log in", perform: viewModel.showLogIn)
                    .frame(maxWidth: .infinity)
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbarBackground(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
        .onChange(of: viewModel.isCoolingDown) { _, isCoolingDown in
            // Told once when the countdown starts and once when it ends, not every second (D15).
            let message = isCoolingDown
                ? countdownFormatter.string(secondsRemaining: viewModel.resendSecondsRemaining)
                : String(localized: "verify.resendReady")
            AccessibilityNotification.Announcement(message).post()
        }
    }
}

private extension CheckEmailScreen {
    var resendTitle: String {
        viewModel.isCoolingDown
            ? countdownFormatter.string(secondsRemaining: viewModel.resendSecondsRemaining)
            : String(localized: "Resend code")
    }

    func verify() {
        Task { await viewModel.verify() }
    }

    func resend() {
        Task { await viewModel.resend() }
    }
}
