import SwiftUI

struct SecondFactorScreen: View {
    @State var viewModel: SecondFactorViewModel
    private let formatter = AuthErrorFormatter()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                VStack(alignment: .leading, spacing: .xxs) {
                    ScreenTitle("Verify it's you")
                    Text(subtitle)
                        .font(.bodyText)
                        .foregroundStyle(.textSecondary)
                }
                .accessibilityElement(children: .combine)

                if viewModel.step == .emailCode {
                    codeEntry
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .secondFactor))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                actions

                AuthFooter(prompt: "Wrong account?", action: "Back to log in", perform: showLogIn)
                    .frame(maxWidth: .infinity)
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbarBackground(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
    }
}

private extension SecondFactorScreen {
    var subtitle: LocalizedStringKey {
        viewModel.step == .choice
            ? "Confirm with your passkey, or get a code by email."
            : "We sent a 6-digit code to your email."
    }

    var codeEntry: some View {
        VStack(alignment: .leading, spacing: .xs) {
            CodeField(title: "Verification code", text: $viewModel.code, isInvalid: viewModel.codeError != nil)
                .disabled(viewModel.isWorking)
            if let error = viewModel.codeError {
                FieldError(message: formatter.string(for: error, context: .secondFactor))
            } else {
                FieldHint(text: "Valid for 5 minutes")
            }
        }
    }

    @ViewBuilder
    var actions: some View {
        switch viewModel.step {
        case .choice:
            VStack(spacing: .md) {
                Button(action: usePasskey) {
                    HStack(spacing: .xs) {
                        Text("Use passkey")
                        if viewModel.isWorking {
                            ProgressView()
                                .tint(.onAccent)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.primary)
                .disabled(viewModel.isWorking)

                Button(action: showEmailCode) {
                    Text("Send a code by email")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.secondary)
                .disabled(viewModel.isWorking)
            }
        case .emailCode:
            VStack(spacing: .md) {
                Button(action: verify) {
                    HStack(spacing: .xs) {
                        Text("Verify")
                        if viewModel.isWorking {
                            ProgressView()
                                .tint(.onAccent)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.primary)
                .disabled(!viewModel.canVerify)

                Button(action: resend) {
                    Text("Resend code")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.secondary)
                .disabled(viewModel.isWorking)

                Button(action: viewModel.showChoice) {
                    Text("Use a passkey instead")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.secondary)
                .disabled(viewModel.isWorking)
            }
        }
    }

    func usePasskey() {
        Task { await viewModel.usePasskey() }
    }

    func showEmailCode() {
        Task { await viewModel.showEmailCode() }
    }

    func verify() {
        Task { await viewModel.verify() }
    }

    func resend() {
        Task { await viewModel.resend() }
    }

    func showLogIn() {
        Task { await viewModel.showLogIn() }
    }
}
