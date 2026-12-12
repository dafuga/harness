#if DEBUG && targetEnvironment(simulator)
import CryptoKit
import Foundation
import LocalAuthentication

@available(iOS 17.0, *)
final class MemoryVault: VaultStorage {
    static let password = "synthetic-ui-fixture"
    private var journal = VaultContents()
    private let storageKey = P256.KeyAgreement.PrivateKey()
    func permitsCard(_ offer: PrivateBrowserOffer, at connection: BrokerConnection) -> Bool {
        connection.fixture is FixtureBroker && offer.executor == "fixture-executor"
            && offer.origin == "https://accounts.example.test" && offer.field == "payment-details"
            && offer.recipeDigest == String(repeating: "a", count: 64) && offer.action == "fill-card"
            && offer.fields == ["card-number", "expiry-month", "expiry-year", "security-code"]
    }

    func sealCard(_ offer: PrivateBrowserOffer, at connection: BrokerConnection, context: LAContext) throws -> Data {
        guard permitsCard(offer, at: connection), let cardRecord else { throw BrokerError.invalidRequest }
        return try offer.sealCard(cardRecord, now: Int64(Date().timeIntervalSince1970 * 1_000)) {
            try storageKey.sharedSecretFromKeyAgreement(with: $0)
        }
    }

    let profileKey = (try? BrokerProtocol.random32Bytes()) ?? Data()
    private var cardRecord: Data?
    func hasCard() throws -> Bool { cardRecord != nil }
    func saveCard(_ card: VaultCard) async throws {
        guard cardRecord == nil else { throw DeviceVaultError.duplicateService }
        cardRecord = try card.seal(to: storageKey.publicKey)
    }
    func deleteCard() async throws { cardRecord = nil }

    private var records: [VaultEntry]

    init(empty: Bool) {
        if ProcessInfo.processInfo.arguments.contains("--site-logins") {
            records = Self.siteLogins()
            return
        }
        records = empty ? [] : [VaultEntry(service: "Demo registry", username: "demo", password: Self.password)]
    }

    /// Two logins for one site under other names. Only the second holds the password the fixture broker accepts.
    private static func siteLogins() -> [VaultEntry] {
        [("work-registry", "work@example.test", "synthetic-wrong-login"),
         ("home-registry", "home@example.test", password)].map { name, username, secret in
            var entry = VaultEntry(service: name, username: username, password: secret)
            entry.domain = "registry.example"
            return entry
        }
    }

    func labels() throws -> [EntryLabel] {
        records.map {
            EntryLabel(id: $0.id, service: $0.service, twoFactorEveryTime: $0.twoFactorEveryTime,
                       username: $0.username, domain: $0.domain)
        }
    }

    func read(_ id: UUID, context: LAContext) throws -> VaultEntry {
        guard let entry = records.first(where: { $0.id == id }) else { throw DeviceVaultError.missingEntry }
        return entry
    }

    func save(_ entry: VaultEntry, context: LAContext) throws {
        try entry.validate()
        records.removeAll { $0.id == entry.id }
        records.append(entry)
    }

    func delete(_ id: UUID) throws {
        records.removeAll { $0.id == id }
    }

    func importReceipts() throws -> [StoredImportReceipt] { journal.importReceipts }

    func saveImport(_ entries: [VaultEntry], receipt: StoredImportReceipt, context: LAContext) throws {
        try VaultContents.checkImportServices(entries.map(\.service), existing: records.map(\.service))
        if try journal.appendImport(entries, receipt: receipt, seal: {
            try VaultCiphertext.seal($0, to: storageKey.publicKey)
        }) {
            records.append(contentsOf: entries)
        }
    }

    func confirmImport(_ receipt: StoredImportReceipt) throws { journal.confirmImport(receipt) }

    func export(context: LAContext) throws -> [VaultEntry] { records }
    func previousRestore(from source: String) throws -> VaultBackup.Receipt? { nil }
    func restore(_ entries: [VaultEntry], receipt: VaultBackup.Receipt, source: String, context: LAContext) throws {
        records = entries
    }
    func recoveryBackupMetadata() throws -> RecoveryBackupMetadata? { journal.recoveryBackup }
    func recordRecoveryBackup(_ metadata: RecoveryBackupMetadata) throws { journal.recoveryBackup = metadata }
    func restoreFromRecoveryKey(
        _ entries: [VaultEntry], metadata: RecoveryBackupMetadata, context: LAContext
    ) throws {
        records = entries
        journal.recoveryBackup = metadata
    }
}
#endif
