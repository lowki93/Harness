import SwiftUI

struct SignUpScreen: View {
    @State var viewModel: SignUpViewModel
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

            if let message = viewModel.message {
                Section {
                    Text(message)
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
                AccessibilityNotification.Announcement(announcement).post()
            }
        }
    }

    /// The first error on screen, read out to VoiceOver when it appears.
    private var announcement: String? {
        viewModel.emailError ?? viewModel.passwordError ?? viewModel.confirmationError ?? viewModel.message
    }

    @ViewBuilder
    private func errorText(_ error: String?) -> some View {
        if let error {
            Text(error)
                .font(.footnote)
                .foregroundStyle(.red)
        }
    }

    private func submit() {
        Task { await viewModel.submit() }
    }
}
