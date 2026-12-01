import SwiftUI

struct LogInScreen: View {
    @State var viewModel: LogInViewModel
    private let formatter = AuthErrorFormatter()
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

            if let error = viewModel.error {
                Section {
                    Text(formatter.string(for: error))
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
        .task { await viewModel.load() }
        .onChange(of: viewModel.error) { _, error in
            if let error {
                AccessibilityNotification.Announcement(formatter.string(for: error)).post()
            }
        }
    }
}

private extension LogInScreen {
    func submit() {
        Task { await viewModel.submit() }
    }
}
