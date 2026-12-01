import SwiftUI

/// Validation message under a field.
struct FieldError: View {
    let message: String

    var body: some View {
        Text(message)
            .font(Typography.label)
            .foregroundStyle(Color(.danger))
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
