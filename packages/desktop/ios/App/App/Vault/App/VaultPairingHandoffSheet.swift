import SwiftUI

extension PairingHandoff {
    @MainActor private static var taken = false

    /// The launch offer, handed out once per app launch so reopening the Vault never replays it.
    @MainActor
    static func take() -> String? {
        guard !taken, let payload = payload(in: ProcessInfo.processInfo.environment) else { return nil }
        taken = true
        return payload
    }
}

/// Opens the pairing review over the Vault when the app was launched with an offer.
@available(iOS 17.0, *)
struct VaultPairingHandoffSheet: ViewModifier {
    let model: VaultModel
    let offer: String?
    @State private var shown: Bool?

    func body(content: Content) -> some View {
        content
            .task { if shown == nil { shown = offer != nil } }
            .sheet(isPresented: Binding(get: { shown == true }, set: { shown = $0 })) {
                PairingView(model: model, handoff: offer)
            }
    }
}
