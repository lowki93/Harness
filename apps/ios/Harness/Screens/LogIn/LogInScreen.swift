import SwiftUI

struct LogInScreen: View {
    @State var viewModel: LogInViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: Field?

    private enum Field { case email, password }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                BrandHeader()
                ScreenTitle("Log in")

                VStack(alignment: .leading, spacing: .md) {
                    LabeledField(title: "Email") {
                        TextField("Email", text: $viewModel.email, prompt: Text(verbatim: "name@example.com"))
                            .textFieldStyle(.harness(isFocused: focus == .email))
                            .textContentType(.username)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .submitLabel(.next)
                            .focused($focus, equals: .email)
                            .onSubmit { focus = .password }
                    }
                    LabeledField(title: "Password") {
                        PasswordField(
                            title: "Password",
                            text: $viewModel.password,
                            contentType: .password,
                            isFocused: focus == .password
                        )
                        .focused($focus, equals: .password)
                        .onSubmit { submit() }
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .logIn))
                }

                Button(action: submit) {
                    HStack(spacing: .xs) {
                        Text("Log in")
                        if viewModel.isSending {
                            ProgressView()
                                .tint(.onAccent)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.primary)
                .disabled(!viewModel.canSubmit)

                AuthFooter(prompt: "No account yet?", action: "Sign up", perform: viewModel.showSignUp)
                    .frame(maxWidth: .infinity)
            }
            .padding(.lg)
        }
        .background(Color.background)
        .toolbar(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
    }
}

private extension LogInScreen {
    func submit() {
        Task { await viewModel.submit() }
    }
}
