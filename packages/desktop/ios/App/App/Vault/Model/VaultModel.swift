import CryptoKit
import Foundation
import LocalAuthentication
import Observation

@available(iOS 17.0, *)
@MainActor
protocol DeviceBroker {
    func pending(publishing key: VaultAddKeyPublication?, sign: BrokerClient.Sign) async throws -> BrokerClient.Pending
    func history(sign: BrokerClient.Sign) async throws -> [BrokerClient.HistoryEntry]
    func enrollDecisionKey(publicKey: Data, sign: BrokerClient.Sign, decisionSign: BrokerClient.Sign) async throws
    func decide(_ decision: BrokerClient.Decision, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign) async throws
    func decideVaultAdd(
        _ decision: VaultAddDecision, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign
    ) async throws -> VaultAddDelivery?
    func privateBrowserOffer(sign: BrokerClient.Sign) async throws -> PrivateBrowserOffer?
    func approveBrowserViewer(code: String, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign) async throws -> Bool
    func submitSealedFields(_ payload: Data, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign) async throws -> Bool
    func refusePrivateBrowser(_ offer: PrivateBrowserOffer, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign) async throws -> Bool
    func submitPrivateBrowserFields(
        _ values: [String], for offer: PrivateBrowserOffer, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign
    ) async throws -> Bool
    func pendingImports(sign: BrokerClient.Sign) async throws -> BrokerClient.PendingImports
    func decideImport(
        _ decision: PasswordImportDecision, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign
    ) async throws -> PasswordImportDelivery?
    func completeImport(_ completion: PasswordImportCompletion, sign: BrokerClient.Sign) async throws
    func upload(_ blob: Data, recipientID: String, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign) async throws
    func download(sign: BrokerClient.Sign) async throws -> Data
    func uploadRecoveryBackup(
        _ blob: Data, challengeSign: BrokerClient.Sign?, sign: BrokerClient.Sign
    ) async throws -> BackupVersionInfo?
    func downloadRecoveryBackup(versionID: String?, sign: BrokerClient.Sign) async throws -> BackupDownload
}

@available(iOS 17.0, *)
extension BrokerClient: DeviceBroker {}

@available(iOS 17.0, *)
@MainActor
@Observable
final class VaultModel {
    let keychain: Keychain
    let keys: DeviceKeys
    let vault: any VaultStorage
    let authenticate: (String) async throws -> LAContext
    let fixtureSign: BrokerClient.Sign?
    var connections: [BrokerConnection]
    var importReceipts: [StoredImportReceipt] = []
    var entries: [EntryLabel] = []
    var history: [BrokerClient.HistoryEntry] = []
    var historyError: String?
    var recoveryBackup: RecoveryBackupMetadata?
    var showRecoverySetupPrompt = false
    var error: String?
    var workInProgress = false

    var shouldOfferRecoverySetup: Bool {
        VaultRecoveryBackup.shouldOfferForExistingVault(
            entryCount: entries.count, hasRecoveryBackup: recoveryBackup != nil
        )
    }

    init(
        vault: (any VaultStorage)? = nil,
        authenticate: ((String) async throws -> LAContext)? = nil,
        fixtureConnections: [BrokerConnection]? = nil,
        fixtureSign: BrokerClient.Sign? = nil
    ) {
        let keychain = Keychain()
        let keys = DeviceKeys(keychain: keychain)
        self.keychain = keychain
        self.keys = keys
        self.vault = vault ?? VaultStore(keychain: keychain, keys: keys)
        self.authenticate = authenticate ?? keys.authenticate
        self.fixtureSign = fixtureSign
        connections = fixtureConnections ?? []
        if fixtureConnections == nil { loadConnections() }
        do {
            try loadEntries()
        } catch {
            self.error = "Couldn’t open the vault settings. Unlock your device and reopen the app."
        }
    }

    func accounts(for request: BrokerRequest) -> VaultAccountMatch {
        .resolve(service: request.service, site: request.site ?? request.websiteDomain,
                 account: request.account, entries: entries.map(\.candidate))
    }

    /// Only a login still offered for this request can be released.
    func entry(_ id: UUID?, for request: BrokerRequest) -> EntryLabel? {
        guard let id, accounts(for: request).offered.contains(where: { $0.id == id }) else { return nil }
        return entries.first { $0.id == id }
    }

    /// A deferred sign-in sends only the password; its code is asked for by a later request.
    func requiresServiceOTP(for request: BrokerRequest, entry id: UUID? = nil) -> Bool {
        if request.codeOnly == true { return true }
        return request.approvalOnly != true && request.deferredOtp != true
            && (request.requireServiceOtp == true || entry(id, for: request)?.twoFactorEveryTime == true)
    }

    func isCurrent(_ connection: BrokerConnection) -> Bool {
        connections.contains { $0 === connection }
    }

    func client(for connection: BrokerConnection) throws -> any DeviceBroker {
        guard isCurrent(connection) else { throw DeviceVaultError.invalidConfiguration }
        if let fixture = connection.fixture { return fixture }
        return try connection.configuration.client()
    }

    func retryPoll() {
        connections.forEach { $0.retryPoll() }
    }

    func loadHistory() async {
        let approvers = connections.filter { $0.configuration.role == .approver }
        guard !approvers.isEmpty else {
            history = []
            historyError = nil
            return
        }
        var collected: [BrokerClient.HistoryEntry] = []
        var hadFailure = false
        for connection in approvers {
            do {
                let api = try client(for: connection)
                let rows = try await api.history(sign: signer(for: connection))
                collected.append(contentsOf: rows)
            } catch {
                hadFailure = true
            }
        }
        history = collected.sorted { $0.time > $1.time }
        historyError = hadFailure ? "Could not load history" : nil
    }

    func signer(for connection: BrokerConnection) -> BrokerClient.Sign {
        { input in
            guard self.isCurrent(connection) else { throw DeviceVaultError.invalidConfiguration }
            if let fixtureSign = self.fixtureSign { return try fixtureSign(input) }
            return try self.keys.signingKey(for: connection).signature(for: input).rawRepresentation
        }
    }

    func loadEntries() throws {
        entries = try vault.labels().sorted { $0.service.localizedStandardCompare($1.service) == .orderedAscending }
        importReceipts = try vault.importReceipts()
        recoveryBackup = try vault.recoveryBackupMetadata()
    }

    @discardableResult
    func perform(at connection: BrokerConnection? = nil, _ operation: () async throws -> Void) async -> Bool {
        guard !workInProgress else { return false }
        workInProgress = true
        defer { workInProgress = false }
        do {
            try await operation()
            return true
        } catch let failure as LAError where [.userCancel, .systemCancel, .appCancel].contains(failure.code) {
            return false
        } catch {
            let failure = PollFailure(error)
            if let connection, failure.isOffline {
                connection.fail(failure)
            } else {
                self.error = Self.message(for: error)
            }
            return false
        }
    }
}

@available(iOS 17.0, *)
extension VaultModel {
    func withDecisionKey<T>(
        at connection: BrokerConnection, context: LAContext,
        _ operation: (BrokerClient.Sign) async throws -> T
    ) async throws -> T {
        if let fixtureSign { return try await operation(fixtureSign) }
        let key = try keys.decisionSigningKey(for: connection, context: context, create: true)
        let decisionSign: BrokerClient.Sign = { input in
            guard self.isCurrent(connection) else { throw DeviceVaultError.invalidConfiguration }
            return try key.signature(for: input).rawRepresentation
        }
        return try await DecisionKeyRoute.perform(
            isConfirmed: { try keys.isDecisionKeyConfirmed(for: connection) },
            confirm: { try keys.confirmDecisionKey(for: connection) },
            enrol: {
                try await client(for: connection).enrollDecisionKey(
                    publicKey: key.publicKey.x963Representation,
                    sign: signer(for: connection), decisionSign: decisionSign
                )
            },
            withDecisionKey: { try await operation(decisionSign) },
            withSigningKey: { try await operation(signer(for: connection)) }
        )
    }
}
