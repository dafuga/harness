import CryptoKit
import Foundation

func check(_ condition: Bool, _ message: String) {
    if !condition {
        fputs("FAIL: \(message)\n", stderr)
        exit(1)
    }
}

func checkThrows(_ message: String, _ block: () throws -> Void) {
    do {
        try block()
        fputs("FAIL: expected error: \(message)\n", stderr)
        exit(1)
    } catch {}
}

// 1. Offline recovery key generation, formatting and parsing.
let secretA = try VaultRecoveryBackup.generateKey()
let secretB = try VaultRecoveryBackup.generateKey()
check(secretA.count == 32, "recovery key must be 32 bytes")
check(secretA != secretB, "two generated recovery keys must differ")

let formatted = try VaultRecoveryBackup.formatKey(secretA)
check(formatted.hasPrefix("HV1-"), "formatted key must have HV1- prefix")
check(try VaultRecoveryBackup.parseKey(formatted) == secretA, "formatted key must round-trip")
let messy = formatted.lowercased().replacingOccurrences(of: "-", with: "  ")
check(try VaultRecoveryBackup.parseKey(messy) == secretA, "lowercase/space-separated key must parse")
let withoutPrefix = String(formatted.dropFirst(4)).replacingOccurrences(of: "-", with: "")
check(try VaultRecoveryBackup.parseKey(withoutPrefix) == secretA, "raw base32 without prefix must parse")
checkThrows("short key rejected") { _ = try VaultRecoveryBackup.parseKey("HV1-ABCD-1234") }
checkThrows("invalid characters rejected") { _ = try VaultRecoveryBackup.parseKey("HV1-0000-OOOO-IIII-LLLL") }

// 2. Seal & open using SealedRecovery pattern (no second Apple device, no 4 manual values).
var entry1 = VaultEntry(service: "github", username: "daniel", password: "synthetic-recovery-password-1")
entry1.domain = "github.com"
entry1.twoFactorEveryTime = true
entry1.notes = "synthetic-note"
let entry2 = VaultEntry(service: "cloudflare", username: "ops@example.test", password: "synthetic-recovery-password-2")
let createdAt: Int64 = 1_765_000_000_000

let blob = try VaultRecoveryBackup.seal([entry1, entry2], secret: secretA, createdAt: createdAt)
check(blob.starts(with: Data("HVRB1".utf8)), "blob must start with HVRB1 magic")
check(blob.count <= VaultBackup.maxBlobSize, "blob must fit broker maxBlobSize")

let opened = try VaultRecoveryBackup.open(blob, secret: secretA)
check(opened.createdAt == createdAt, "restored timestamp must match")
check(opened.entries.count == 2, "restored entry count must match")
check(opened.entries[0] == entry1, "first entry must round-trip identically")
check(opened.entries[1] == entry2, "second entry must round-trip identically")

// Wrong key and tampered bytes must be rejected.
checkThrows("wrong recovery key must fail") { _ = try VaultRecoveryBackup.open(blob, secret: secretB) }
for offset in [5, 21, 33, blob.count - 1] {
    var tampered = blob
    tampered[offset] ^= 0x01
    checkThrows("tampered byte at \(offset) must fail") { _ = try VaultRecoveryBackup.open(tampered, secret: secretA) }
}
checkThrows("legacy JSON blob must not open as recovery backup") {
    _ = try VaultRecoveryBackup.open(Data("{\"message\":\"\",\"signature\":\"\"}".utf8), secret: secretA)
}

// 3. Migration: pre-update VaultContents JSON without recoveryBackup decodes cleanly.
let storageKey = P256.KeyAgreement.PrivateKey()
let sealedEntry = try VaultCiphertext.seal(entry1, to: storageKey.publicKey)
var legacyContents = VaultContents()
legacyContents.entries = [sealedEntry]
let encoded = try JSONEncoder().encode(legacyContents)
let decoded = try JSONDecoder().decode(VaultContents.self, from: encoded)
check(decoded.entries.count == 1, "existing encrypted entries must survive migration")
check(decoded.recoveryBackup == nil, "pre-update vault must have nil recoveryBackup")

// 4. First-login prompt and existing-vault offer triggers.
check(
    VaultRecoveryBackup.shouldPromptAfterFirstLogin(previousCount: 0, newCount: 1, hasRecoveryBackup: false),
    "first login added must prompt to save recovery key"
)
check(
    !VaultRecoveryBackup.shouldPromptAfterFirstLogin(previousCount: 1, newCount: 2, hasRecoveryBackup: false),
    "second login must not re-trigger first-login modal"
)
check(
    !VaultRecoveryBackup.shouldPromptAfterFirstLogin(previousCount: 0, newCount: 1, hasRecoveryBackup: true),
    "already-configured recovery backup must not prompt"
)
check(
    VaultRecoveryBackup.shouldOfferForExistingVault(entryCount: 3, hasRecoveryBackup: false),
    "existing vault with logins and no recovery key must offer setup"
)
check(
    !VaultRecoveryBackup.shouldOfferForExistingVault(entryCount: 0, hasRecoveryBackup: false),
    "empty vault must not show existing-vault offer banner"
)
check(
    !VaultRecoveryBackup.shouldOfferForExistingVault(entryCount: 3, hasRecoveryBackup: true),
    "configured vault must not show existing-vault offer banner"
)
