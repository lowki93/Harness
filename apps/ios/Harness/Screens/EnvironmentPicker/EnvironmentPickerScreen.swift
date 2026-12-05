#if DEBUG
import SwiftUI

/// Sheet listing the API environments with their URL and a checkmark on the active one.
/// Debug-only and English-only: it is a developer tool, not part of the product.
struct EnvironmentPickerScreen: View {
    @State var viewModel: EnvironmentPickerViewModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List(viewModel.environments, id: \.self) { environment in
                Button {
                    Task {
                        await viewModel.select(environment)
                        dismiss()
                    }
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: .xxs) {
                            Text(verbatim: environment.rawValue.capitalized)
                                .font(.bodyText)
                            Text(verbatim: environment.baseURL.absoluteString)
                                .font(.label)
                                .foregroundStyle(.textSecondary)
                        }
                        Spacer()
                        if environment == viewModel.active {
                            Image(systemName: "checkmark")
                        }
                    }
                }
                .foregroundStyle(.textPrimary)
            }
            .navigationTitle(Text(verbatim: "API environment"))
            .navigationBarTitleDisplayMode(.inline)
        }
        .task { await viewModel.load() }
        .presentationDetents([.medium])
    }
}
#endif
