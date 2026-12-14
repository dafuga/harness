import Foundation
import LocalAuthentication

@available(iOS 17.0, *)
extension VaultModel {
    func retryVaultAddReceipt(using api: any DeviceBroker, at connection: BrokerConnection) async {
        guard let receipt = scopedImportReceipts(for: connection)
            .first(where: { $0.isVaultAdd && !$0.confirmed && $0.expiresAt > .now }) else { return }
        await sendVaultAddReceipt(receipt, using: api, at: connection, context: nil)
    }

    func sendVaultAddReceipt(
        _ receipt: StoredImportReceipt, using api: any DeviceBroker,
        at connection: BrokerConnection, context: LAContext?
    ) async {
        do {
            let stored = VaultAddDecision(stored: receipt.completion.importId,
                                          digest: receipt.completion.ciphertextSha256)
            if let context {
                _ = try await withDecisionKey(at: connection, context: context) { decisionSign in
                    try await api.decideVaultAdd(stored, challengeSign: signer(for: connection), sign: decisionSign)
                }
            } else {
                _ = try await api.decideVaultAdd(stored, challengeSign: nil, sign: signer(for: connection))
            }
            try vault.confirmImport(receipt)
            importReceipts = try vault.importReceipts()
        } catch {
            // The atomic Keychain save keeps the receipt for an idempotent retry.
        }
    }
}
