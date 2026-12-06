import Foundation

/// Checks the launch hand-off of a pairing offer against the same parser a scanned code uses.
func verifyPairingHandoff() -> Bool {
    let now = PairingOffer.timestamp
    let offer: [String: Any] = [
        "origin": "https://broker.example", "nonce": BrokerProtocol.base64url(Data(repeating: 7, count: 32)),
        "expiresAt": now + 60_000, "computerPublicKey": BrokerProtocol.base64url(Data(repeating: 9, count: 32)),
    ]
    guard let json = try? JSONSerialization.data(withJSONObject: offer) else { return false }
    let payload = "vault-pair:v2:" + BrokerProtocol.base64url(json)
    let launch = [PairingHandoff.variable: payload, "HOME": "/"]
    guard PairingHandoff.payload(in: ["HOME": "/"]) == nil,
          PairingHandoff.payload(in: [PairingHandoff.variable: ""]) == nil,
          let handed = PairingHandoff.payload(in: launch), handed == payload,
          let parsed = try? PairingOffer(scan: handed, now: now),
          parsed.origin == "https://broker.example" else { return false }
    // A handed-over offer gets no shortcut: an expired or malformed one is refused like a bad scan.
    let expired = (try? PairingOffer(scan: handed, now: now + 60_000)) == nil
    let malformed = PairingHandoff.payload(in: [PairingHandoff.variable: "vault-pair:v1:abc"])
        .map { (try? PairingOffer(scan: $0, now: now)) == nil } ?? false
    return expired && malformed
}

exit(verifyPairingHandoff() ? 0 : 2)
