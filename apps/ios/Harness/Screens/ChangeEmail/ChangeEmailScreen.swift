import SwiftUI

struct ChangeEmailScreen: View {
    @State var viewModel: ChangeEmailViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: ChangeEmailViewModel.Field?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                BrandHeader()
                ScreenTitle("Change email")

                VStack(alignment: .leading, spacing: .md) {
                    VStack(alignment: .leading, spacing: .xxs) {
                        LabeledField(title: "New email") {
                            TextField("New email", text: $viewModel.email, prompt: Text(verbatim: "name@example.com"))
                                .textFieldStyle(.harness(isInvalid: emailMessage != nil, isFocused: focus == .email))
                                .textContentType(.emailAddress)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .submitLabel(.next)
                                .focused($focus, equals: .email)
                                .onSubmit { focus = .password }
                        }
                        if let message = emailMessage {
                            FieldError(message: message)
                        }
                    }

                    VStack(alignment: .leading, spacing: .xxs) {
                        LabeledField(title: "Current password") {
                            PasswordField(
                                title: "Current password",
                                text: $viewModel.password,
                                contentType: .password,
                                isInvalid: viewModel.passwordError != nil,
                                isFocused: focus == .password
                            )
                            .focused($focus, equals: .password)
                            .onSubmit { submit() }
                        }
                        if let error = viewModel.passwordError {
                            FieldError(message: formatter.string(for: error, context: .changeEmail))
                        }
                    }
                }

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .changeEmail))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                VStack(spacing: .md) {
                    Button(action: submit) {
                        HStack(spacing: .xs) {
                            Text("Send code")
                            if viewModel.isSubmitting {
                                ProgressView()
                                    .tint(.onAccent)
                            }
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.primary)
                    .disabled(!viewModel.canSubmit)

                    Button(action: viewModel.cancel) {
                        Text("Cancel")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.secondary)
                    .disabled(viewModel.isSubmitting)
                }
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbarBackground(.hidden, for: .navigationBar)
        .onChange(of: focus) { old, _ in
            if let old { viewModel.fieldDidLoseFocus(old) }
        }
        .onChange(of: fieldAnnouncement) { _, announcement in
            if let announcement {
                AccessibilityNotification.Announcement(announcement).post()
            }
        }
    }
}

private extension ChangeEmailScreen {
    /// The error under the email field: not a valid address, or refused by the server.
    var emailMessage: String? {
        if let error = viewModel.emailError { return formatter.string(for: error) }
        if let error = viewModel.emailRequestError { return formatter.string(for: error, context: .changeEmail) }
        return nil
    }

    /// The first field error on screen, read out to VoiceOver when it appears; the banner announces itself.
    var fieldAnnouncement: String? {
        emailMessage ?? viewModel.passwordError.map { formatter.string(for: $0, context: .changeEmail) }
    }

    func submit() {
        Task { await viewModel.submit() }
    }
}
