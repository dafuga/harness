import SwiftUI

/// The empty Requests screen while the Harness Vault is unused and the standalone Credential
/// Vault app keeps data on this iPhone: one button takes over from that app.
@available(iOS 17.0, *)
struct CredentialVaultMoveView: View {
    let model: VaultModel
    @State private var failure: String?
    @State private var moving = false

    var body: some View {
        ContentUnavailableView {
            Label("Move your Vault to Harness", systemImage: "arrow.right.circle")
        } description: {
            Text("Harness can take over from the Credential Vault app on this iPhone, keeping the same computers and saved logins. It asks for Face ID once and leaves Credential Vault as it is.")
        } actions: {
            Button("Move from Credential Vault", action: move)
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(moving || model.workInProgress)
                .accessibilityIdentifier("move-credential-vault")
            if moving { ProgressView("Moving") }
            if let failure {
                Text(failure)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .accessibilityIdentifier("move-credential-vault-error")
            }
        }
    }

    private func move() {
        failure = nil
        moving = true
        Task {
            failure = await model.moveFromCredentialVault()
            moving = false
        }
    }
}

/// The same action as rows of a Settings section, beside "Pair a computer".
@available(iOS 17.0, *)
struct CredentialVaultMoveRow: View {
    let model: VaultModel
    @State private var failure: String?
    @State private var moving = false

    var body: some View {
        Button("Move from Credential Vault", systemImage: "arrow.right.circle", action: move)
            .disabled(moving || model.workInProgress)
            .accessibilityIdentifier("move-credential-vault-settings")
        if moving { ProgressView("Moving") }
        if let failure {
            Text(failure)
                .font(.footnote)
                .foregroundStyle(.red)
        }
    }

    private func move() {
        failure = nil
        moving = true
        Task {
            failure = await model.moveFromCredentialVault()
            moving = false
        }
    }
}

/// Keeps a flag for whether the move can be offered: checked when the screen appears, when the
/// app comes back to the front and when the computers change.
@available(iOS 17.0, *)
struct CredentialVaultMoveAvailability: ViewModifier {
    let model: VaultModel
    @Binding var available: Bool
    @Environment(\.scenePhase) private var scenePhase

    func body(content: Content) -> some View {
        content.task(id: Scope(active: scenePhase == .active, computers: model.connections.count)) {
            available = model.credentialVaultMoveAvailable
        }
    }

    private struct Scope: Equatable {
        let active: Bool
        let computers: Int
    }
}
