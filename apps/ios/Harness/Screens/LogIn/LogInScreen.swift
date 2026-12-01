import SwiftUI

struct LogInScreen: View {
    @State var viewModel: LogInViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: Field?

    private enum Field { case email, password }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                BrandHeader()
                Text("Log in")
                    .font(Typography.title)
                    .foregroundStyle(Color(.textPrimary))
                    .accessibilityAddTraits(.isHeader)

                VStack(alignment: .leading, spacing: Spacing.md) {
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
                    ErrorBanner(message: formatter.string(for: error))
                }

                Button(action: submit) {
                    HStack(spacing: Spacing.xs) {
                        Text("Log in")
                        if viewModel.isSending {
                            ProgressView()
                        }
                    }
                }
                .buttonStyle(.primary)
                .disabled(!viewModel.canSubmit)

                AuthFooter(prompt: "No account yet?", action: "Sign up", perform: viewModel.showSignUp)
            }
            .padding(Spacing.lg)
        }
        .background(Color(.background))
        .toolbar(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
    }
}

private extension LogInScreen {
    func submit() {
        Task { await viewModel.submit() }
    }
}
