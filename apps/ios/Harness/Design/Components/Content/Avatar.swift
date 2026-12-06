import SwiftUI

/// Circular profile photo, or the initials on the field fill with an accent ring when there is no photo
/// or it fails to load. The caller picks the size; VoiceOver reads it as one image, "Profile photo".
struct Avatar: View {
    let initials: String
    let url: URL?
    let size: Size
    /// A photo is on its way: the current picture stays, dimmed, under a spinner (AC18).
    var isLoading = false

    var body: some View {
        Group {
            if let url {
                AsyncImage(url: url) { phase in
                    if let image = phase.image {
                        image.resizable().scaledToFill()
                    } else {
                        initialsView
                    }
                }
            } else {
                initialsView
            }
        }
        .opacity(isLoading ? Opacity.md : 1)
        .overlay {
            if isLoading {
                ProgressView()
                    .tint(.accent)
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Profile photo")
        .accessibilityAddTraits(.isImage)
    }
}

private extension Avatar {
    var initialsView: some View {
        Text(initials)
            .font(size.value >= Size.xxxxxl.value ? .screenTitle : .headlineStrong)
            .foregroundStyle(.accent)
            .frame(width: size, height: size)
            .background(.field, in: Circle())
            .overlay(Circle().strokeBorder(.accent, lineWidth: .md))
    }
}
