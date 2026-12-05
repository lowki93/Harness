import SwiftUI

#if DEBUG
import UIKit

extension Notification.Name {
    static let deviceDidShake = Notification.Name("harness.deviceDidShake")
}

extension UIWindow {
    /// Debug builds only: a shake opens the environment picker (D5).
    open override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        super.motionEnded(motion, with: event)
        if motion == .motionShake {
            NotificationCenter.default.post(name: .deviceDidShake, object: nil)
        }
    }
}

private struct EnvironmentPickerModifier: ViewModifier {
    @State private var isPresented = false

    func body(content: Content) -> some View {
        content
            .onReceive(NotificationCenter.default.publisher(for: .deviceDidShake)) { _ in isPresented = true }
            .sheet(isPresented: $isPresented) {
                EnvironmentPickerScreen(viewModel: appDependencies.makeEnvironmentPickerViewModel())
            }
    }
}
#endif

extension View {
    /// Debug builds open the environment picker on a shake; release builds compile none of it and use staging (D9).
    func environmentPicker() -> some View {
        #if DEBUG
        modifier(EnvironmentPickerModifier())
        #else
        self
        #endif
    }
}
