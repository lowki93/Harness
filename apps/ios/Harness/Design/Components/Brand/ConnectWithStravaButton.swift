import SwiftUI

/// The official "Connect with Strava" button: Strava's own image, unmodified, is the whole button (D1, D30).
/// Strava's brand rules fix its look, so it takes no Harness style; it is 48 pt high, which also meets the 44 pt target.
struct ConnectWithStravaButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(.connectWithStrava)
                .resizable()
                .scaledToFit()
                .frame(height: Size.xl.value)
        }
        .buttonStyle(.link)
        .accessibilityLabel("Connect with Strava")
    }
}
