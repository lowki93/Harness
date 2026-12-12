import SwiftUI

struct ConfirmEmailScreen: View {
    @State var viewModel: ConfirmEmailViewModel
    private let formatter = AuthErrorFormatter()
    private let countdownFormatter = CountdownFormatter()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                VStack(alignment: .leading, spacing: .xxs) {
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
                        FieldError(message: formatter.string(for: error, context: .confirmEmail))
                    } else {
                        FieldHint(text: "Valid for 15 minutes")
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .confirmEmail))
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
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationTitle("Check your email")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(viewModel.isSending)
        .toolbarBackground(.hidden, for: .navigationBar)
        // Leaving by the back button cancels the change on this device (D18).
        .onDisappear { Task { await viewModel.leave() } }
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

private extension ConfirmEmailScreen {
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
