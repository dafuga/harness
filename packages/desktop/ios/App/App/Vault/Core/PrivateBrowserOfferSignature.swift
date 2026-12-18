import CryptoKit
import Foundation

/// The protected browser executors this app build trusts for private entry.
enum PrivateBrowserExecutorPins {
    /// Broker origin to the executor's public key (x9.63, base64url), as printed by
    /// `harness credential executor-key` in the administrator install step. The key is public.
    /// An origin without a pin is refused, so private entry stays off until it is added.
    static let keys = validated(Bundle.main.infoDictionary ?? [:])

    static func validated(_ info: [String: Any]) -> [String: String] {
        let primary = validPin(info["HarnessPrimaryBrowserPublicKey"])
        let mb2 = validPin(info["HarnessMB2BrowserPublicKey"])
        guard primary != mb2 else { return [:] }
        var pins: [String: String] = [:]
        pins["https://pb-mac.novaylo.com"] = primary
        pins["https://pb-mb2.novaylo.com"] = mb2
        return pins
    }

    private static func validPin(_ value: Any?) -> String? {
        guard let pin = value as? String,
              pin.utf8.count == 87,
              let bytes = try? BrokerProtocol.decode(pin, size: 65),
              (try? P256.Signing.PublicKey(x963Representation: bytes)) != nil
        else { return nil }
        return pin
    }
}

extension BrokerClient {
    struct PrivateOfferReply: Decodable {
        let offer: PrivateBrowserOffer?
        let signature: String?

        /// An offer is used only when the pinned executor signed all of it for this phone, so a
        /// changed tunnel or proxy cannot swap the encryption key or the reviewed action.
        func verified(origin: String, deviceID: String, executorKey: String?) throws -> PrivateBrowserOffer? {
            guard let offer else { return nil }
            guard let executorKey, let signature else { throw BrokerError.invalidRequest }
            let key = try P256.Signing.PublicKey(
                x963Representation: BrokerProtocol.decode(executorKey, size: 65)
            )
            let proof = try P256.Signing.ECDSASignature(
                rawRepresentation: BrokerProtocol.decode(signature, size: 64)
            )
            guard key.isValidSignature(proof, for: offer.signedBytes(origin: origin, deviceID: deviceID)) else {
                throw BrokerError.invalidRequest
            }
            return offer
        }
    }
}

extension PrivateBrowserOffer {
    /// Names the one request being refused, so it can never end a later one.
    func refusal() throws -> Data {
        try JSONEncoder().encode(["requestId": requestId, "decision": "deny"])
    }

    /// CB-OFFER-V1, byte for byte what the executor signs.
    func signedBytes(origin brokerOrigin: String, deviceID: String) -> Data {
        let lines = [
            "CB-OFFER-V1", brokerOrigin, deviceID, requestId, executor, origin, tabId, field,
            (fields ?? []).joined(separator: ","), recipeDigest, action, runnerPublicKey,
            runnerFingerprint, String(expiresAt)
        ]
        return Data(lines.joined(separator: "\n").utf8)
    }
}
