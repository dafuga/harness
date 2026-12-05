#if DEBUG && targetEnvironment(simulator)
import CryptoKit
import Foundation

/// MOCK: places a synthetic invite where a trusted Mac would copy one. It needs the pairing fixture
/// over the synthetic Vault, so the offer is never sent to the broker it names.
enum VaultInviteFixture {
    /// Anything shown over the synthetic Vault carries the MOCK label.
    static var isMockVault: Bool { ProcessInfo.processInfo.arguments.contains("--vault-ui-test") }

    static var isRequested: Bool {
        let arguments = ProcessInfo.processInfo.arguments
        return ["--vault-ui-test", "--pairing-fixture", "--vault-invite-fixture"].allSatisfy(arguments.contains)
    }

    @MainActor private static var placed = false

    /// Once per launch, so a taken invite does not come back.
    @MainActor
    static func placeIfRequested(in directory: URL = FileManager.default.temporaryDirectory) {
        guard isRequested, !placed else { return }
        placed = true
        let fields: [String: Any] = [
            "origin": "https://cb-mac.novaylo.com",
            "nonce": BrokerProtocol.base64url(Data(repeating: 47, count: 32)),
            "computerPublicKey": BrokerProtocol.base64url(
                Curve25519.KeyAgreement.PrivateKey().publicKey.rawRepresentation),
            "expiresAt": PairingOffer.timestamp + 120_000,
        ]
        let offer = "vault-pair:v2:" + BrokerProtocol.base64url(try! JSONSerialization.data(withJSONObject: fields))
        try? Data(offer.utf8).write(to: directory.appendingPathComponent(VaultInvite.fileName))
        print("MOCK: placed a synthetic Vault invite")
    }
}
#endif
