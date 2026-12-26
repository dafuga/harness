import CryptoKit
import Foundation
import LocalAuthentication

@available(iOS 17.0, *)
struct EntryLabel: Identifiable, Equatable {
    let id: UUID
    let service: String
    let twoFactorEveryTime: Bool
    var username = ""
    var domain: String? = nil

    var candidate: VaultAccountCandidate {
        VaultAccountCandidate(id: id, service: service, domain: domain,
                              username: username, twoFactorEveryTime: twoFactorEveryTime)
    }
}

@available(iOS 17.0, *)
@MainActor
protocol VaultStorage {
    func permitsCard(_ offer: PrivateBrowserOffer, at connection: BrokerConnection) -> Bool
    func sealCard(_ offer: PrivateBrowserOffer, at connection: BrokerConnection, context: LAContext) throws -> Data
    func hasCard() throws -> Bool
    func saveCard(_ card: VaultCard) async throws
    func deleteCard() async throws
    func labels() throws -> [EntryLabel]
    func read(_ id: UUID, context: LAContext) throws -> VaultEntry
    func save(_ entry: VaultEntry, context: LAContext) throws
    func delete(_ id: UUID) throws
    func importReceipts() throws -> [StoredImportReceipt]
    func saveImport(_ entries: [VaultEntry], receipt: StoredImportReceipt, context: LAContext) throws
    func confirmImport(_ receipt: StoredImportReceipt) throws
    func export(context: LAContext) throws -> [VaultEntry]
    func previousRestore(from source: String) throws -> VaultBackup.Receipt?
    func restore(_ entries: [VaultEntry], receipt: VaultBackup.Receipt, source: String, context: LAContext) throws
    func recoveryBackupMetadata() throws -> RecoveryBackupMetadata?
    func recordRecoveryBackup(_ metadata: RecoveryBackupMetadata) throws
    func restoreFromRecoveryKey(
        _ entries: [VaultEntry], metadata: RecoveryBackupMetadata, context: LAContext
    ) throws
}

@available(iOS 17.0, *)
@MainActor
struct VaultStore: VaultStorage {
    let keychain: Keychain
    let keys: DeviceKeys
    private let account = "encrypted-vault"

    func labels() throws -> [EntryLabel] {
        try storedVault().entries.map {
            EntryLabel(id: $0.id, service: $0.service, twoFactorEveryTime: $0.twoFactorEveryTime,
                       username: $0.username ?? "", domain: $0.domain)
        }
    }

    func read(_ id: UUID, context: LAContext) throws -> VaultEntry {
        guard let record = try storedVault().entries.first(where: { $0.id == id }) else {
            throw DeviceVaultError.missingEntry
        }
        let key = try keys.agreement(.vault, context: context)
        return try record.open { try key.sharedSecretFromKeyAgreement(with: $0) }
    }

    func save(_ entry: VaultEntry, context: LAContext) throws {
        var vault = try storedVault()
        guard !vault.entries.contains(where: { $0.id != entry.id && $0.service == entry.service }) else {
            throw DeviceVaultError.duplicateService
        }
        let key = try keys.agreementPublicKey(.vault, context: context, create: vault.entries.isEmpty)
        let record = try VaultCiphertext.seal(entry, to: key)
        vault.entries.removeAll { $0.id == entry.id }
        vault.entries.append(record)
        try store(vault)
    }

    func delete(_ id: UUID) throws {
        var vault = try storedVault()
        vault.entries.removeAll { $0.id == id }
        try store(vault)
    }

    func importReceipts() throws -> [StoredImportReceipt] {
        try storedVault().importReceipts
    }

    func saveImport(_ entries: [VaultEntry], receipt: StoredImportReceipt, context: LAContext) throws {
        var vault = try storedVault()
        let key = try keys.agreementPublicKey(.vault, context: context, create: vault.entries.isEmpty)
        if try vault.appendImport(entries, receipt: receipt, seal: { try VaultCiphertext.seal($0, to: key) }) {
            try store(vault)
        }
    }

    func confirmImport(_ receipt: StoredImportReceipt) throws {
        var vault = try storedVault()
        if vault.confirmImport(receipt) { try store(vault) }
    }

    func export(context: LAContext) throws -> [VaultEntry] {
        let entries = try storedVault().entries
        guard !entries.isEmpty else { return [] }
        let key = try keys.agreement(.vault, context: context)
        return try entries.map { record in
            try record.open { try key.sharedSecretFromKeyAgreement(with: $0) }
        }
    }

    func previousRestore(from source: String) throws -> VaultBackup.Receipt? {
        try storedVault().restorations[source]
    }

    func restore(_ entries: [VaultEntry], receipt: VaultBackup.Receipt, source: String, context: LAContext) throws {
        var vault = try storedVault()
        let key = try keys.agreementPublicKey(.vault, context: context, create: vault.entries.isEmpty)
        guard Set(entries.map(\.service)).count == entries.count else { throw BackupError.invalid }
        vault.entries = try entries.map { try VaultCiphertext.seal($0, to: key) }
        vault.restorations[source] = receipt
        try store(vault)
    }

    func recoveryBackupMetadata() throws -> RecoveryBackupMetadata? {
        try storedVault().recoveryBackup
    }

    func recordRecoveryBackup(_ metadata: RecoveryBackupMetadata) throws {
        var vault = try storedVault()
        vault.recoveryBackup = metadata
        try store(vault)
    }

    func restoreFromRecoveryKey(
        _ entries: [VaultEntry], metadata: RecoveryBackupMetadata, context: LAContext
    ) throws {
        guard Set(entries.map(\.service)).count == entries.count else { throw BackupError.invalid }
        var vault = try storedVault()
        let key: P256.KeyAgreement.PublicKey
        if let existing = try? keys.agreementPublicKey(.vault, context: context, create: vault.entries.isEmpty) {
            key = existing
        } else {
            // Face ID reset invalidates the old Secure Enclave key; replace it with a fresh key bound to current Face ID.
            try keychain.remove(DeviceKeys.Agreement.vault.rawValue)
            key = try keys.agreementPublicKey(.vault, context: context, create: true)
        }
        vault.entries = try entries.map { try VaultCiphertext.seal($0, to: key) }
        vault.recoveryBackup = metadata
        try store(vault)
    }

    private func storedVault() throws -> VaultContents {
        guard let data = try keychain.read(account) else { return VaultContents() }
        return try JSONDecoder().decode(VaultContents.self, from: data)
    }

    private func store(_ vault: VaultContents) throws {
        try keychain.write(JSONEncoder().encode(vault), to: account)
    }
}

/// Separate from VaultContents so login imports, sync and recovery cannot include the card.
@available(iOS 17.0, *)
extension VaultStore {
    // Never accept a website or recipe supplied by the requesting agent as its own authorization.
    func permitsCard(_ offer: PrivateBrowserOffer, at connection: BrokerConnection) -> Bool {
        #if HARNESS_PAYPAL_CARD_FILL
        return connection.fixture == nil && connection.configuration.role == .approver
            && offer.permitsPayPalCard(broker: connection.machine.origin, now: Int64(Date().timeIntervalSince1970 * 1_000))
        #elseif HARNESS_SAVED_CARD_FILL
        return connection.fixture == nil && connection.configuration.role == .approver
            && offer.permitsPinnedSavedCard(broker: connection.machine.origin, now: Int64(Date().timeIntervalSince1970 * 1_000))
        #else
        return false
        #endif
    }

    func sealCard(_ offer: PrivateBrowserOffer, at connection: BrokerConnection, context: LAContext) throws -> Data {
        guard permitsCard(offer, at: connection), let record = try keychain.read(cardAccount)
        else { throw BrokerError.privateEntryUnavailable }
        let key = try keys.agreement(.card, context: context)
        return try offer.sealCard(record, now: Int64(Date().timeIntervalSince1970 * 1_000)) {
            try key.sharedSecretFromKeyAgreement(with: $0)
        }
    }

    private var cardAccount: String { "device-card-v1" }

    func hasCard() throws -> Bool {
        try keychain.read(cardAccount) != nil
    }

    func saveCard(_ card: VaultCard) async throws {
        let context = try await keys.authenticate("Save a payment card on this iPhone")
        defer { context.invalidate() }
        try Task.checkCancellation()
        guard try !hasCard() else { throw DeviceVaultError.duplicateService }
        let recipient = try keys.agreementPublicKey(.card, context: context, create: true)
        try keychain.write(card.seal(to: recipient), to: cardAccount)
    }

    func deleteCard() async throws {
        let context = try await keys.authenticate("Remove the payment card from this iPhone")
        defer { context.invalidate() }
        try Task.checkCancellation()
        try keychain.remove(cardAccount)
    }
}
