import SwiftUI
import URLRouting

struct LogInScreen: View {
    @State var viewModel: LogInViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: LogInViewModel.Field?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                BrandHeader()
                ScreenTitle("Log in")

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
                                contentType: .password,
                                isInvalid: viewModel.passwordError != nil,
                                isFocused: focus == .password
                            )
                            .focused($focus, equals: .password)
                            .onSubmit { submit() }
                        }
                        fieldError(viewModel.passwordError)
                    }
                    Button("Forgot password?", action: showForgotPassword)
                        .buttonStyle(.link)
                        .fontWeight(.semibold)
                        .foregroundStyle(.accent)
                        .frame(minHeight: .lg)
                }

                if let message = bannerMessage {
                    ErrorBanner(message: message)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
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
        .onOpenURL { url in
            // Anything that is not a code link is ignored (D10).
            guard let link = try? Link.router.match(url: url) else { return }
            Task { await viewModel.open(link) }
        }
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

private extension LogInScreen {
    var bannerMessage: String? {
        if let error = viewModel.error { return formatter.string(for: error, context: .logIn) }
        return viewModel.notice.map { formatter.string(for: $0) }
    }

    /// The first field error on screen, read out to VoiceOver when it appears; the banner announces itself.
    var fieldAnnouncement: CredentialsError? {
        viewModel.emailError ?? viewModel.passwordError
    }

    @ViewBuilder
    func fieldError(_ error: CredentialsError?) -> some View {
        if let error {
            FieldError(message: formatter.string(for: error))
        }
    }

    func showForgotPassword() {
        Task { await viewModel.showForgotPassword() }
    }

    func submit() {
        Task { await viewModel.submit() }
    }
}
