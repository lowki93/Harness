import SwiftUI

/// Validation message under a field.
struct FieldError: View {
    let message: String

    var body: some View {
        Text(message)
            .font(.label)
            .foregroundStyle(.danger)
    }
}
