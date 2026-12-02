import SwiftUI

struct SignUpScreen: View {
    @State var viewModel: SignUpViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: SignUpViewModel.Field?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                BrandHeader()
                ScreenTitle("Sign up")

                VStack(alignment: .leading, spacing: .md) {
                    VStack(alignment: .leading, spacing: .xxs) {
                        LabeledField(title: "Email") {
                            TextField("Email", text: $viewModel.email, prompt: Text(verbatim: "name@example.com"))
                                .textFieldStyle(.harness(isInvalid: viewModel.emailError != nil, isFocused: focus == .email))
                                .textContentType(.username)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .submitLabel(.next)
                                .focused($focus, equals: .email)
                                .onSubmit { focus = .password }
                        }
                        fieldError(viewModel.emailError)
                    }

                    VStack(alignment: .leading, spacing: .xxs) {
                        LabeledField(title: "Password") {
                            PasswordField(
                                title: "Password",
                                text: $viewModel.password,
                                contentType: .newPassword,
                                submitLabel: .next,
                                isInvalid: viewModel.passwordError != nil,
                                isFocused: focus == .password
                            )
                            .focused($focus, equals: .password)
                            .onSubmit { focus = .confirmation }
                        }
                        if let error = viewModel.passwordError {
                            FieldError(message: formatter.string(for: error))
                        } else {
                            FieldHint(text: "8 to 128 characters")
                        }
                    }

                    VStack(alignment: .leading, spacing: .xxs) {
                        LabeledField(title: "Confirm password") {
                            PasswordField(
                                title: "Confirm password",
                                text: $viewModel.confirmation,
                                contentType: .newPassword,
                                isInvalid: viewModel.confirmationError != nil,
                                isFocused: focus == .confirmation
                            )
                            .focused($focus, equals: .confirmation)
                            .onSubmit { submit() }
                        }
                        fieldError(viewModel.confirmationError)
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .signUp))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                Button(action: submit) {
                    HStack(spacing: .xs) {
                        Text("Sign up")
                        if viewModel.isSending {
                            ProgressView()
                                .tint(.onAccent)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.primary)
                .disabled(!viewModel.canSubmit)

                AuthFooter(prompt: "Already have an account?", action: "Log in", perform: viewModel.showLogIn)
                    .frame(maxWidth: .infinity)
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
        .onChange(of: focus) { old, _ in
            if let old { viewModel.fieldDidLoseFocus(old) }
        }
        .onChange(of: fieldAnnouncement) { _, announcement in
            if let announcement {
                AccessibilityNotification.Announcement(formatter.string(for: announcement)).post()
            }
        }
    }
}

private extension SignUpScreen {
    /// The first field error on screen, read out to VoiceOver when it appears; the banner announces itself.
    var fieldAnnouncement: CredentialsError? {
        viewModel.emailError ?? viewModel.passwordError ?? viewModel.confirmationError
    }

    @ViewBuilder
    func fieldError(_ error: CredentialsError?) -> some View {
        if let error {
            FieldError(message: formatter.string(for: error))
        }
    }

    func submit() {
        Task { await viewModel.submit() }
    }
}
