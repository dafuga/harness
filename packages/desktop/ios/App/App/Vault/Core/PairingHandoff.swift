import Foundation

/// A pairing offer the installing computer hands to the app in its launch environment, in place of
/// a camera scan. Only a computer this iPhone trusts for development can set that environment, and
/// the offer still goes through the same review and Face ID step as a scanned code.
public enum PairingHandoff {
    public static let variable = "HARNESS_VAULT_PAIR_OFFER"

    /// The handed-over payload, or nil when the launch carries none. `PairingOffer` does the parsing.
    public static func payload(in environment: [String: String]) -> String? {
        guard let payload = environment[variable], !payload.isEmpty else { return nil }
        return payload
    }
}
