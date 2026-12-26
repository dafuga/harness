import CryptoKit
import Foundation

/// Pure protocol helpers for private-browser viewer admission and method allowlisting.
/// Matches `packages/remote/src/utils/networking-security/viewerCode.ts` and `remoteIdentity.ts`.
enum PrivateBrowserViewerCode {
    static let pairMethod = "browserPair"
    static let allowedMethods: Set<String> = [
        "browserStatus", "browserFrame", "browserControl",
        "browserInput", "browserReload", "browserEnd"
    ]
    private static let label = "harness-remote/v1/viewer-code"

    struct Parts {
        let hostKey: String
        let deviceKey: String
        let hostNumber: String
        let deviceNumber: String
    }

    static func validHostId(_ value: String) -> Bool {
        value.range(of: "\\A[a-f0-9]{40}\\z", options: .regularExpression) != nil
    }

    static func validHostNumber(_ value: String) -> Bool {
        guard value.range(of: "\\A[A-Za-z0-9_-]{43}\\z", options: .regularExpression) != nil,
            let raw = RemoteCoding.data(base64url: value)
        else { return false }
        return raw.count == 32
    }

    /// First 40 lowercase hex chars of SHA-256 over the 65-byte uncompressed P-256 public key.
    static func hostIdentity(hostKey: String) -> String? {
        guard let bytes = RemoteCoding.data(base64url: hostKey),
            bytes.count == 65, bytes.first == 4
        else { return nil }
        return String(RemoteCoding.hex(RemoteCoding.sha256(bytes)).prefix(40))
    }

    /// Uncompressed P-256 public key (base64url) derived from a stored raw 32-byte device secret.
    static func devicePublicKey(secret: String) -> String? {
        guard let raw = RemoteCoding.data(base64url: secret),
            let key = try? P256.KeyAgreement.PrivateKey(rawRepresentation: raw)
        else { return nil }
        return RemoteCoding.base64url(key.publicKey.x963Representation)
    }

    static func commitment(deviceNumber: String) -> String {
        let bytes = digest(["commitment", deviceNumber])
        return RemoteCoding.base64url(bytes)
    }

    static func code(_ parts: Parts) -> String {
        let bytes = digest(["code", parts.hostKey, parts.deviceKey, parts.hostNumber, parts.deviceNumber])
        let value = bytes.prefix(6).reduce(UInt64(0)) { ($0 << 8) | UInt64($1) }
        return String(format: "%06llu", value % 1_000_000)
    }

    static func randomNumber() -> String {
        RemoteCoding.base64url(RemoteCoding.random(32))
    }

    private static func digest(_ fields: [String]) -> Data {
        let text = ([label] + fields).joined(separator: "\n")
        return RemoteCoding.sha256(Data(text.utf8))
    }
}
