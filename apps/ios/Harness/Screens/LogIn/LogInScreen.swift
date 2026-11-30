import SwiftUI

struct LogInScreen: View {
    @State var viewModel: LogInViewModel
    @FocusState private var focus: Field?

    private enum Field { case email, password }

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
                PasswordField(title: "Password", text: $viewModel.password, contentType: .password)
                    .focused($focus, equals: .password)
                    .onSubmit { submit() }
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
                        Text("Log in")
                        if viewModel.isSending {
                            Spacer()
                            ProgressView()
                        }
                    }
                }
                .disabled(!viewModel.canSubmit)

                Button("Create an account", action: viewModel.showSignUp)
            }
        }
        .navigationTitle("Log in")
        .onChange(of: viewModel.message) { _, message in
            if let message {
                AccessibilityNotification.Announcement(message).post()
            }
        }
    }

    private func submit() {
        Task { await viewModel.submit() }
    }
}
