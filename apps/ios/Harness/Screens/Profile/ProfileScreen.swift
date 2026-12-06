import SwiftUI

struct ProfileScreen: View {
    @State var viewModel: ProfileViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: ProfileViewModel.Field?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                BrandHeader()
                ScreenTitle("Profile")

                if let profile = viewModel.profile {
                    Avatar(initials: profile.initials, url: profile.avatarURL, size: .xxxl)
                        .frame(maxWidth: .infinity)
                }

                fieldsSection

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .profile))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                actions
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbarBackground(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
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

private extension ProfileScreen {
    var fieldsSection: some View {
        VStack(alignment: .leading, spacing: .md) {
            VStack(alignment: .leading, spacing: .xxs) {
                LabeledField(title: "Username") {
                    HStack(spacing: .xxs) {
                        Text(verbatim: "@")
                            .font(.bodyText)
                            .foregroundStyle(.textSecondary)
                            .accessibilityHidden(true)
                        TextField("Username", text: $viewModel.username)
                            .textContentType(.username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .submitLabel(.next)
                            .focused($focus, equals: .username)
                            .onSubmit { focus = .fullName }
                    }
                    .fieldChrome(isInvalid: usernameMessage != nil, isFocused: focus == .username)
                }
                if let message = usernameMessage {
                    FieldError(message: message)
                } else {
                    FieldHint(text: "3 to 20 characters: a–z, 0–9, - and _")
                }
            }

            VStack(alignment: .leading, spacing: .xxs) {
                LabeledField(title: "Full name") {
                    TextField("Full name", text: $viewModel.fullName)
                        .textFieldStyle(.harness(isInvalid: fullNameMessage != nil, isFocused: focus == .fullName))
                        .textContentType(.name)
                        .submitLabel(.done)
                        .focused($focus, equals: .fullName)
                        .onSubmit { save() }
                }
                if let message = fullNameMessage {
                    FieldError(message: message)
                } else {
                    FieldHint(text: "Optional, up to 50 characters")
                }
            }
        }
    }

    var actions: some View {
        VStack(spacing: .md) {
            Button(action: save) {
                HStack(spacing: .xs) {
                    Text("Save")
                    if viewModel.isSaving {
                        ProgressView()
                            .tint(.onAccent)
                    }
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.primary)
            .disabled(!viewModel.canSave)

            Button(action: viewModel.cancel) {
                Text("Cancel")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.secondary)
            .disabled(viewModel.isSaving)
        }
    }

    /// The error under the username: the rule, or "taken" from the server.
    var usernameMessage: String? {
        if let error = viewModel.usernameError { return formatter.string(for: error) }
        if let error = viewModel.usernameRequestError { return formatter.string(for: error, context: .profile) }
        return nil
    }

    var fullNameMessage: String? {
        viewModel.fullNameError.map { formatter.string(for: $0) }
    }

    /// The first field error on screen, read out to VoiceOver when it appears; the banner announces itself.
    var fieldAnnouncement: String? {
        usernameMessage ?? fullNameMessage
    }

    func save() {
        Task { await viewModel.save() }
    }
}
