import SwiftUI

struct ForgotPasswordScreen: View {
    @State var viewModel: ForgotPasswordViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var isEmailFocused: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                BrandHeader()

                VStack(alignment: .leading, spacing: .xxs) {
                    ScreenTitle("Reset your password")
                    Text("Enter your email and we will send you a code.")
                        .font(.bodyText)
                        .foregroundStyle(.textSecondary)
                }
                .accessibilityElement(children: .combine)

                VStack(alignment: .leading, spacing: .xxs) {
                    LabeledField(title: "Email") {
                        TextField("Email", text: $viewModel.email, prompt: Text(verbatim: "name@example.com"))
                            .textFieldStyle(.harness(isInvalid: viewModel.emailError != nil, isFocused: isEmailFocused))
                            .textContentType(.username)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .submitLabel(.send)
                            .focused($isEmailFocused)
                            .onSubmit { submit() }
                    }
                    if let error = viewModel.emailError {
                        FieldError(message: formatter.string(for: error))
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .forgotPassword))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                Button(action: submit) {
                    HStack(spacing: .xs) {
                        Text("Send code")
                        if viewModel.isSending {
                            ProgressView()
                                .tint(.onAccent)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.primary)
                .disabled(!viewModel.canSubmit)

                AuthFooter(prompt: "Remembered it?", action: "Back to log in", perform: showLogIn)
                    .frame(maxWidth: .infinity)
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbarBackground(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
        .onChange(of: isEmailFocused) { old, _ in
            if old { viewModel.fieldDidLoseFocus() }
        }
        .onChange(of: viewModel.emailError) { _, error in
            if let error {
                AccessibilityNotification.Announcement(formatter.string(for: error)).post()
            }
        }
    }
}

private extension ForgotPasswordScreen {
    func submit() {
        Task { await viewModel.submit() }
    }

    func showLogIn() {
        Task { await viewModel.showLogIn() }
    }
}
