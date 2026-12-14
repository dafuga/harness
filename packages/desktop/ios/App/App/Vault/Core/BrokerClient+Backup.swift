import Foundation

public struct BackupVersionInfo: Codable, Equatable, Identifiable, Sendable {
    public let id: String
    public let createdAt: Int64
    public let sha256: String
    public let size: Int

    public init(id: String, createdAt: Int64, sha256: String, size: Int) {
        self.id = id
        self.createdAt = createdAt
        self.sha256 = sha256
        self.size = size
    }
}

public struct BackupDownload: Sendable {
    public let blob: Data
    public let versionID: String?
    public let versions: [BackupVersionInfo]

    public init(blob: Data, versionID: String?, versions: [BackupVersionInfo]) {
        self.blob = blob
        self.versionID = versionID
        self.versions = versions
    }
}

extension BrokerClient {
    private struct Download: Decodable {
        let blob: String
        let versionId: String?
        let versions: [BackupVersionInfo]?
    }
    private struct Upload: Encodable { let recipientDeviceId: String; let blob: String }
    private struct RecoveryUpload: Encodable { let kind = "recovery"; let blob: String }
    private struct RecoveryUploadResponse: Decodable { let ok: Bool; let version: BackupVersionInfo? }
    private struct RecoveryQuery: Encodable { let kind = "recovery"; let versionId: String? }

    public func upload(_ blob: Data, recipientID: String, challengeSign: Sign? = nil, sign: Sign) async throws {
        guard blob.count <= VaultBackup.maxBlobSize else { throw BackupError.tooLarge }
        guard BrokerProtocol.validDeviceID(recipientID) else { throw BrokerError.invalidDevice }
        let payload = try JSONEncoder().encode(Upload(
            recipientDeviceId: recipientID, blob: BrokerProtocol.base64url(blob)
        ))
        let response: Acknowledgment = try await authenticated(
            .backupPut, payload: payload, challengeSign: challengeSign, sign: sign
        )
        guard response.ok else { throw BrokerError.malformedResponse }
    }

    public func download(sign: Sign) async throws -> Data {
        let result: Download = try await authenticated(.backupGet, payload: Data(), sign: sign)
        let blob = try BrokerProtocol.decode(result.blob)
        guard blob.count <= VaultBackup.maxBlobSize else { throw BackupError.tooLarge }
        return blob
    }

    public func uploadRecoveryBackup(
        _ blob: Data, challengeSign: Sign? = nil, sign: Sign
    ) async throws -> BackupVersionInfo? {
        guard blob.count <= VaultBackup.maxBlobSize else { throw BackupError.tooLarge }
        let payload = try JSONEncoder().encode(RecoveryUpload(blob: BrokerProtocol.base64url(blob)))
        let response: RecoveryUploadResponse = try await authenticated(
            .backupPut, payload: payload, challengeSign: challengeSign, sign: sign
        )
        guard response.ok else { throw BrokerError.malformedResponse }
        return response.version
    }

    public func downloadRecoveryBackup(versionID: String? = nil, sign: Sign) async throws -> BackupDownload {
        let payload = try JSONEncoder().encode(RecoveryQuery(versionId: versionID))
        let result: Download = try await authenticated(.backupGet, payload: payload, sign: sign)
        let blob = try BrokerProtocol.decode(result.blob)
        guard blob.count <= VaultBackup.maxBlobSize else { throw BackupError.tooLarge }
        return BackupDownload(blob: blob, versionID: result.versionId, versions: result.versions ?? [])
    }
}
