import Foundation

@available(iOS 17.0, *)
extension VaultModel {
    func saveRecoveryBackup(secret: Data, at targets: [BrokerConnection]) async -> Bool {
        await perform {
            let approvers = targets.filter { $0.configuration.role == .approver && isCurrent($0) }
            guard !approvers.isEmpty else { throw DeviceVaultError.invalidConfiguration }
            var keyBytes = secret
            defer { keyBytes.resetBytes(in: keyBytes.startIndex..<keyBytes.endIndex) }
            let context = try await authenticate("Encrypt a recovery backup of this vault")
            defer { context.invalidate() }
            let entries = try vault.export(context: context)
            let createdAt = Int64(Date().timeIntervalSince1970 * 1_000)
            let blob = try VaultRecoveryBackup.seal(entries, secret: keyBytes, createdAt: createdAt)
            var latestVersionID: String?
            for connection in approvers {
                let api = try client(for: connection)
                let version = try await withDecisionKey(at: connection, context: context) { decisionSign in
                    try await api.uploadRecoveryBackup(
                        blob, challengeSign: signer(for: connection), sign: decisionSign
                    )
                }
                latestVersionID = version?.id ?? latestVersionID
            }
            let metadata = RecoveryBackupMetadata(
                keyFingerprint: BrokerProtocol.fingerprint(keyBytes),
                lastBackedUpAt: createdAt,
                versionID: latestVersionID
            )
            try vault.recordRecoveryBackup(metadata)
            try loadEntries()
        }
    }

    func updateRecoveryBackup(keyText: String, at targets: [BrokerConnection]) async -> Bool {
        var parsed: Data
        do {
            parsed = try VaultRecoveryBackup.parseKey(keyText)
        } catch {
            self.error = Self.message(for: error)
            return false
        }
        defer { parsed.resetBytes(in: parsed.startIndex..<parsed.endIndex) }
        return await saveRecoveryBackup(secret: parsed, at: targets)
    }

    func fetchRecoveryBackupVersions(at connection: BrokerConnection) async -> [BackupVersionInfo] {
        var versions: [BackupVersionInfo] = []
        await perform(at: connection) {
            let api = try client(for: connection)
            let download = try await api.downloadRecoveryBackup(versionID: nil, sign: signer(for: connection))
            versions = download.versions
        }
        return versions
    }

    func restoreWithRecoveryKey(
        _ keyText: String, versionID: String?, at connection: BrokerConnection
    ) async -> Int? {
        var restoredCount: Int?
        await perform(at: connection) {
            var secret = try VaultRecoveryBackup.parseKey(keyText)
            defer { secret.resetBytes(in: secret.startIndex..<secret.endIndex) }
            let api = try client(for: connection)
            let context = try await authenticate("Restore your vault with your recovery key")
            defer { context.invalidate() }
            let download = try await api.downloadRecoveryBackup(versionID: versionID, sign: signer(for: connection))
            let opened = try VaultRecoveryBackup.open(download.blob, secret: secret)
            let metadata = RecoveryBackupMetadata(
                keyFingerprint: BrokerProtocol.fingerprint(secret),
                lastBackedUpAt: opened.createdAt,
                versionID: download.versionID
            )
            try vault.restoreFromRecoveryKey(opened.entries, metadata: metadata, context: context)
            try loadEntries()
            restoredCount = opened.entries.count
        }
        return restoredCount
    }
}
