import SwiftUI

/// Pairs from a handed-over invite. Face ID starts at once: there is no address to check and no
/// button to press first, and cancelling pairs nothing.
@available(iOS 17.0, *)
struct VaultInviteView: View {
    let model: VaultModel
    let offer: PairingOffer
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @State private var outcome: Outcome?
    @State private var work: Task<Void, Never>?

    private enum Outcome {
        case paired
        case notPaired(String)
    }

    var body: some View {
        NavigationStack {
            Group {
                switch outcome {
                case .paired:
                    ContentUnavailableView("Pairing complete", systemImage: "checkmark.shield",
                        description: Text("This iPhone can now approve requests."))
                case .notPaired(let reason):
                    ContentUnavailableView("Not paired", systemImage: "xmark.shield", description: Text(reason))
                case nil:
                    ProgressView("Pairing with Face ID")
                }
            }
            .navigationTitle("Set up approvals")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(outcome == nil ? "Cancel" : "Done") { dismiss() }
                }
            }
            #if DEBUG && targetEnvironment(simulator)
            .safeAreaInset(edge: .bottom) {
                if VaultInviteFixture.isMockVault {
                    Text("MOCK").font(.headline).padding(8).accessibilityIdentifier("mock-badge")
                }
            }
            #endif
        }
        .onAppear { start() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { work?.cancel() }
        }
        .onDisappear { work?.cancel() }
    }

    private func start() {
        guard work == nil else { return }
        work = Task {
            do {
                try await model.pair(offer)
                try Task.checkCancellation()
                outcome = .paired
            } catch is CancellationError {
                outcome = .notPaired("Pairing was cancelled. Send a new invite from your Mac.")
            } catch {
                outcome = .notPaired(Self.message(for: error))
            }
        }
    }

    private static func message(for error: Error) -> String {
        switch error {
        case PairingError.expired, BrokerError.http(404), BrokerError.http(410):
            "This invite has ended. Send a new one from your Mac."
        case PairingError.activationUnconfirmed:
            "Your Mac hasn’t confirmed this iPhone yet. Check it there before sending a new invite."
        case BrokerError.http(429):
            "There were too many attempts. Wait a minute, then send a new invite from your Mac."
        default:
            VaultModel.message(for: error)
        }
    }
}

/// Takes an invite when the open Vault becomes active, or shows the one it was opened for.
@available(iOS 17.0, *)
struct VaultInviteReceiver: ViewModifier {
    let model: VaultModel
    let opening: PairingOffer?
    @Environment(\.scenePhase) private var scenePhase
    @State private var arrival: Arrival?
    @State private var opened = false

    private struct Arrival: Identifiable {
        let id = UUID()
        let offer: PairingOffer
    }

    func body(content: Content) -> some View {
        content
            .task {
                guard !opened else { return }
                opened = true
                if let opening { arrival = Arrival(offer: opening) }
            }
            .onChange(of: scenePhase) { _, phase in
                guard phase == .active,
                      let offer = VaultInvite.take(from: FileManager.default.temporaryDirectory) else { return }
                arrival = Arrival(offer: offer)
            }
            .sheet(item: $arrival) { VaultInviteView(model: model, offer: $0.offer) }
    }
}
