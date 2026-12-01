import CryptoKit
import Foundation
import Security

public enum RecoveryBackupError: Error, Equatable {
    case invalidKey
    case wrongKeyOrTampered
    case malformedBlob
}

public struct RecoveryBackupMetadata: Codable, Equatable, Sendable {
    public let keyFingerprint: String
    public let lastBackedUpAt: Int64
    public let versionID: String?

    public init(keyFingerprint: String, lastBackedUpAt: Int64, versionID: String? = nil) {
        self.keyFingerprint = keyFingerprint
        self.lastBackedUpAt = lastBackedUpAt
        self.versionID = versionID
    }
}

/// Offline recovery-key vault backup following the SealedRecovery pattern:
/// HVRB1 (5) || salt (16) || nonce (12) || AES-256-GCM(ciphertext || tag 16),
/// with HKDF-SHA256 derived from a 32-byte offline secret and salt authenticated in AAD.
public enum VaultRecoveryBackup {
    private static let magic = Data("HVRB1".utf8)
    private static let info = Data("harness/vault/v1/recovery-backup".utf8)
    private static let aadPrefix = Data("harness/vault/v1/recovery-backup\n".utf8)
    private static let minBlobSize = 5 + 16 + 12 + 16

    private struct Payload: Codable {
        let version: Int
        let createdAt: Int64
        let entries: [VaultEntry]
    }

    public static func generateKey() throws -> Data {
        try randomBytes(32)
    }

    public static func formatKey(_ secret: Data) throws -> String {
        guard secret.count == 32 else { throw RecoveryBackupError.invalidKey }
        return RecoveryKeyCodec.format(secret)
    }

    public static func parseKey(_ input: String) throws -> Data {
        try RecoveryKeyCodec.parse(input)
    }

    public static func seal(_ entries: [VaultEntry], secret: Data, createdAt: Int64) throws -> Data {
        guard secret.count == 32 else { throw RecoveryBackupError.invalidKey }
        guard createdAt > 0 else { throw BackupError.invalid }
        try validateEntries(entries)
        let salt = try randomBytes(16)
        let nonce = try randomBytes(12)

        var plaintext = try JSONEncoder().encode(Payload(version: 1, createdAt: createdAt, entries: entries))
        defer { plaintext.resetBytes(in: plaintext.startIndex..<plaintext.endIndex) }
        guard plaintext.count < VaultBackup.maxBlobSize else { throw BackupError.tooLarge }

        let key = deriveKey(secret, salt: salt)
        let box = try AES.GCM.seal(
            plaintext, using: key, nonce: AES.GCM.Nonce(data: nonce),
            authenticating: aadPrefix + salt
        )
        let blob = magic + salt + nonce + box.ciphertext + box.tag
        guard blob.count <= VaultBackup.maxBlobSize else { throw BackupError.tooLarge }
        return blob
    }

    public static func open(_ blob: Data, secret: Data) throws -> (entries: [VaultEntry], createdAt: Int64) {
        guard secret.count == 32 else { throw RecoveryBackupError.invalidKey }
        guard blob.count <= VaultBackup.maxBlobSize else { throw BackupError.tooLarge }
        guard blob.count > minBlobSize, blob.starts(with: magic) else { throw RecoveryBackupError.malformedBlob }

        let saltStart = blob.startIndex + 5
        let nonceStart = saltStart + 16
        let bodyStart = nonceStart + 12
        let tagStart = blob.endIndex - 16
        let salt = Data(blob[saltStart..<nonceStart])
        let nonce = Data(blob[nonceStart..<bodyStart])

        var plaintext = try openBox(
            ciphertext: blob[bodyStart..<tagStart], tag: blob[tagStart..<blob.endIndex],
            key: deriveKey(secret, salt: salt), nonceAndSalt: (nonce, salt)
        )
        defer { plaintext.resetBytes(in: plaintext.startIndex..<plaintext.endIndex) }

        let payload = try JSONDecoder().decode(Payload.self, from: plaintext)
        guard payload.version == 1, payload.createdAt > 0 else { throw BackupError.invalid }
        try validateEntries(payload.entries)
        return (payload.entries, payload.createdAt)
    }

    public static func shouldPromptAfterFirstLogin(
        previousCount: Int, newCount: Int, hasRecoveryBackup: Bool
    ) -> Bool {
        previousCount == 0 && newCount > 0 && !hasRecoveryBackup
    }

    public static func shouldOfferForExistingVault(entryCount: Int, hasRecoveryBackup: Bool) -> Bool {
        entryCount > 0 && !hasRecoveryBackup
    }

    private static func openBox(
        ciphertext: Data, tag: Data, key: SymmetricKey, nonceAndSalt: (Data, Data)
    ) throws -> Data {
        do {
            let box = try AES.GCM.SealedBox(
                nonce: AES.GCM.Nonce(data: nonceAndSalt.0), ciphertext: ciphertext, tag: tag
            )
            return try AES.GCM.open(box, using: key, authenticating: aadPrefix + nonceAndSalt.1)
        } catch {
            throw RecoveryBackupError.wrongKeyOrTampered
        }
    }

    private static func deriveKey(_ secret: Data, salt: Data) -> SymmetricKey {
        HKDF<SHA256>.deriveKey(
            inputKeyMaterial: SymmetricKey(data: secret), salt: salt, info: info, outputByteCount: 32
        )
    }

    private static func validateEntries(_ entries: [VaultEntry]) throws {
        guard Set(entries.map(\.id)).count == entries.count,
              Set(entries.map(\.service)).count == entries.count else { throw BackupError.invalid }
        for entry in entries { try entry.validate() }
    }

    private static func randomBytes(_ count: Int) throws -> Data {
        var bytes = Data(count: count)
        let status = bytes.withUnsafeMutableBytes {
            SecRandomCopyBytes(kSecRandomDefault, count, $0.baseAddress!)
        }
        guard status == errSecSuccess else { throw BrokerError.transport }
        return bytes
    }
}

private enum RecoveryKeyCodec {
    private static let alphabet = Array("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")

    static func format(_ secret: Data) -> String {
        let encoded = encodeBase32(secret)
        var groups: [String] = []
        var index = encoded.startIndex
        while index < encoded.endIndex {
            let next = encoded.index(index, offsetBy: 4, limitedBy: encoded.endIndex) ?? encoded.endIndex
            groups.append(String(encoded[index..<next]))
            index = next
        }
        return "HV1-" + groups.joined(separator: "-")
    }

    static func parse(_ input: String) throws -> Data {
        let cleaned = input.uppercased().filter { !$0.isWhitespace && $0 != "-" }
        let body = cleaned.hasPrefix("HV1") ? String(cleaned.dropFirst(3)) : cleaned
        guard body.count == 52 else { throw RecoveryBackupError.invalidKey }
        let decoded = try decodeBase32(body)
        guard decoded.count == 32 else { throw RecoveryBackupError.invalidKey }
        return decoded
    }

    private static func encodeBase32(_ data: Data) -> String {
        var output = ""
        var buffer = 0
        var bits = 0
        for byte in data {
            buffer = (buffer << 8) | Int(byte)
            bits += 8
            while bits >= 5 {
                bits -= 5
                output.append(alphabet[(buffer >> bits) & 0x1F])
            }
        }
        if bits > 0 { output.append(alphabet[(buffer << (5 - bits)) & 0x1F]) }
        return output
    }

    private static func decodeBase32(_ text: String) throws -> Data {
        var lookup: [Character: Int] = [:]
        for (index, char) in alphabet.enumerated() { lookup[char] = index }
        var bytes = Data()
        var buffer = 0
        var bits = 0
        for char in text {
            guard let value = lookup[char] else { throw RecoveryBackupError.invalidKey }
            buffer = (buffer << 5) | value
            bits += 5
            if bits >= 8 {
                bits -= 8
                bytes.append(UInt8((buffer >> bits) & 0xFF))
            }
        }
        return bytes
    }
}
