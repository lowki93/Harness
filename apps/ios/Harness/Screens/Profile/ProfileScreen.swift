import PhotosUI
import SwiftUI

struct ProfileScreen: View {
    @State var viewModel: ProfileViewModel
    private let formatter = AuthErrorFormatter()
    @FocusState private var focus: ProfileViewModel.Field?
    @State private var pickedPhoto: PhotosPickerItem?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                BrandHeader()
                ScreenTitle("Profile")

                photoSection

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
        .onChange(of: pickedPhoto) { _, item in
            if let item { changePhoto(item) }
        }
        .onChange(of: viewModel.photoStatus) { _, status in
            if let announcement = photoAnnouncement(for: status) {
                AccessibilityNotification.Announcement(announcement).post()
            }
        }
        .confirmationDialog("Remove photo?", isPresented: $viewModel.isConfirmingPhotoRemoval, titleVisibility: .visible) {
            Button("Remove photo", role: .destructive, action: removePhoto)
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Your profile will show your initials instead.")
        }
        .onChange(of: fieldAnnouncement) { _, announcement in
            if let announcement {
                AccessibilityNotification.Announcement(announcement).post()
            }
        }
    }
}

private extension ProfileScreen {
    @ViewBuilder
    var photoSection: some View {
        if let profile = viewModel.profile {
            VStack(spacing: .md) {
                Avatar(initials: profile.initials, url: profile.avatarURL, size: .xxxxxl, isLoading: viewModel.isPhotoBusy)

                if viewModel.photoStatus == .uploading {
                    Text("Uploading photo…")
                        .font(.label)
                        .foregroundStyle(.textSecondary)
                }

                HStack(spacing: .md) {
                    PhotosPicker(selection: $pickedPhoto, matching: .images) {
                        Text("Change photo")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.secondary)
                    .disabled(viewModel.isPhotoBusy)

                    if viewModel.canRemovePhoto {
                        Button(action: viewModel.askToRemovePhoto) {
                            Text("Remove photo")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.dangerLink)
                    }
                }

                if case .failed(let error) = viewModel.photoStatus {
                    photoError(error)
                }
            }
            .frame(maxWidth: .infinity)
        }
    }

    func photoError(_ error: AuthError) -> some View {
        VStack(alignment: .leading, spacing: .sm) {
            ErrorBanner(message: formatter.string(for: error, context: .photo))
                .frame(maxWidth: .infinity, alignment: .leading)
            if viewModel.canRetryPhoto {
                Button(action: retryPhoto) {
                    Text("Try again")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.secondary)
            }
        }
        .bannerBackground()
    }

    /// Start, success and removal are read out here; a failure announces itself through its banner.
    func photoAnnouncement(for status: ProfileViewModel.PhotoStatus) -> String? {
        switch status {
        case .uploading: String(localized: "Uploading photo…")
        case .uploaded: String(localized: "Photo updated")
        case .removed: String(localized: "Photo removed")
        case .idle, .removing, .failed: nil
        }
    }

    func changePhoto(_ item: PhotosPickerItem) {
        Task {
            let data = try? await item.loadTransferable(type: Data.self)
            pickedPhoto = nil
            await viewModel.changePhoto(from: data)
        }
    }

    func retryPhoto() {
        Task { await viewModel.retryPhoto() }
    }

    func removePhoto() {
        Task { await viewModel.removePhoto() }
    }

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
