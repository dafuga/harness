import SwiftUI

/// Offers each protected browser this iPhone is not yet connected to. It disappears once the
/// connection is saved.
@available(iOS 17.0, *)
struct ProtectedBrowserSection: View {
    let model: VaultModel
    @State private var browser = PhoneSignInBrowser()

    var body: some View {
        ForEach(model.browsersToConnect, id: \.self) { origin in
            Section("Protected browser") {
                VStack(alignment: .leading, spacing: 6) {
                    Text(URL(string: origin)?.host ?? origin).font(.headline)
                    Text("Sign in once so this iPhone can enter private details in this browser.")
                        .foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
                Button("Sign in with Google", systemImage: "person.badge.key") {
                    Task { await model.connectProtectedBrowser(origin, browse: browser.open) }
                }
                .disabled(model.workInProgress)
                .accessibilityIdentifier("connect-protected-browser")
            }
        }
    }
}
