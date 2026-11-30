import SwiftUI

struct SignUpScreen: View {
    @State var viewModel: SignUpViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: Field?

    private enum Field { case email, password, confirmation }

    var body: some View {
        Form {
            Section {
                TextField("Email", text: $viewModel.email)
                    .textContentType(.username)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.next)
                    .focused($focus, equals: .email)
                    .onSubmit { focus = .password }
                errorText(viewModel.emailError)
            }

            Section {
                PasswordField(title: "Password", text: $viewModel.password, contentType: .newPassword, submitLabel: .next)
                    .focused($focus, equals: .password)
                    .onSubmit { focus = .confirmation }
                errorText(viewModel.passwordError)
                PasswordField(title: "Confirm password", text: $viewModel.confirmation, contentType: .newPassword)
                    .focused($focus, equals: .confirmation)
                    .onSubmit { submit() }
                errorText(viewModel.confirmationError)
            }

            if let error = viewModel.message {
                Section {
                    Text(formatter.string(for: error))
                        .foregroundStyle(.red)
                }
            }

            Section {
                Button(action: submit) {
                    HStack {
                        Text("Sign up")
                        if viewModel.isSending {
                            Spacer()
                            ProgressView()
                        }
                    }
                }
                .disabled(!viewModel.canSubmit)
            }
        }
        .navigationTitle("Sign up")
        .onChange(of: announcement) { _, announcement in
            if let announcement {
                AccessibilityNotification.Announcement(formatter.string(for: announcement)).post()
            }
        }
    }

    /// The first error on screen, read out to VoiceOver when it appears.
    private var announcement: SignUpError? {
        viewModel.emailError ?? viewModel.passwordError ?? viewModel.confirmationError ?? viewModel.message
    }
}

private extension SignUpScreen {
    @ViewBuilder
    func errorText(_ error: SignUpError?) -> some View {
        if let error {
            Text(formatter.string(for: error))
                .font(.footnote)
                .foregroundStyle(.red)
        }
    }

    func submit() {
        Task { await viewModel.submit() }
    }
}
