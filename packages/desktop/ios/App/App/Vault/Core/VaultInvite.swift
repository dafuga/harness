import Foundation

/// The one-time pairing offer a trusted Mac copies into the app container, in place of a camera
/// scan. Only a computer this iPhone trusts for development can write there.
public enum VaultInvite {
    public static let fileName = "vault-invite.txt"
    private static let maximumBytes = 4_096

    /// A handed-over offer is never reviewed by a person, so it may only name a built-in broker.
    static var origins: [String] { LegacyVaultMachine.builtIn.map(\.origin) }

    /// Takes the waiting invite, if any. The file is removed before it is parsed, whatever it holds.
    /// A missing, linked, oversized, malformed, expired or unlisted invite is nil.
    public static func take(from directory: URL, now: Int64 = PairingOffer.timestamp) -> PairingOffer? {
        let file = directory.appendingPathComponent(fileName)
        let files = FileManager.default
        guard let attributes = try? files.attributesOfItem(atPath: file.path) else { return nil }
        let size = (attributes[.size] as? NSNumber)?.intValue ?? Int.max
        let readable = attributes[.type] as? FileAttributeType == .typeRegular && size <= maximumBytes
        let content = readable ? try? Data(contentsOf: file) : nil
        // An invite that cannot be removed could be replayed, so it is not used.
        guard (try? files.removeItem(at: file)) != nil,
              let content, let text = String(data: content, encoding: .utf8),
              let offer = try? PairingOffer(scan: text.trimmingCharacters(in: .whitespacesAndNewlines), now: now),
              origins.contains(offer.origin) else { return nil }
        return offer
    }
}
