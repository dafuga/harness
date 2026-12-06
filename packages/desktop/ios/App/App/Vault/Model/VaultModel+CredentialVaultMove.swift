import CryptoKit
import Foundation
import LocalAuthentication

@available(iOS 17.0, *)
enum CredentialVaultMoveFailure: Error {
    /// The Harness Vault already holds a computer or saved logins; they are never overwritten.
    case vaultInUse
    /// A key of the standalone app cannot be used from this app.
    case keysNotShared
    /// The moved items did not open as a Vault; they were taken out again.
    case notLoaded
}

/// Takes over from the standalone Credential Vault app on the same iPhone: its computers, its
/// device keys and its saved logins are copied into the Harness Vault. Nothing leaves the iPhone,
/// nothing is shown, and that app's own items are only read.
@available(iOS 17.0, *)
extension VaultModel {
    /// One item this move wrote, with what the Harness Vault held under that name before.
    private typealias Written = (account: String, before: Data?)

    /// Whether the move can be offered. Asks for no Face ID.
    var credentialVaultMoveAvailable: Bool {
        #if DEBUG && targetEnvironment(simulator)
        // UI checks see the offer without the other app's data.
        if ProcessInfo.processInfo.arguments.contains("--vault-move-fixture") { return harnessVaultIsUnused }
        #endif
        return harnessVaultIsUnused && CredentialVaultLegacyStore().hasItems
    }

    /// What to tell the person when nothing was moved; nil when it worked or Face ID was cancelled.
    func moveFromCredentialVault() async -> String? {
        guard !workInProgress else { return nil }
        workInProgress = true
        defer { workInProgress = false }
        do {
            guard harnessVaultIsUnused else { throw CredentialVaultMoveFailure.vaultInUse }
            let context = try await authenticate("Move Credential Vault into Harness")
            defer { context.invalidate() }
            let plan = try CredentialVaultMove.plan(from: CredentialVaultLegacyStore().snapshot())
            try proveUsable(plan, context: context)
            guard harnessVaultIsUnused else { throw CredentialVaultMoveFailure.vaultInUse }
            try adopt(plan)
            return nil
        } catch let failure as LAError where [.userCancel, .systemCancel, .appCancel].contains(failure.code) {
            return nil
        } catch {
            return Self.moveMessage(for: error)
        }
    }

    /// Unused means no computer and no saved logins, in memory and in storage. When storage cannot be read it counts as used.
    private var harnessVaultIsUnused: Bool {
        guard connections.isEmpty, fixtureSign == nil else { return false }
        return [CredentialVaultMove.connectionsAccount, CredentialVaultMove.vaultAccount].allSatisfy { account in
            do { return try keychain.read(account) == nil } catch { return false }
        }
    }

    /// Before anything is written: each signing key must sign and the login key must agree, from this app.
    private func proveUsable(_ plan: CredentialVaultMovePlan, context: LAContext) throws {
        do {
            for connection in plan.connections {
                guard let blob = plan.accounts[connection.signingKeyAccount] else { throw DeviceVaultError.missingKey }
                let key = try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: blob)
                _ = try key.signature(for: Data("harness-vault-move-check".utf8))
            }
            guard let blob = plan.accounts[CredentialVaultMove.entryKeyAccount] else { return }
            let key = try SecureEnclave.P256.KeyAgreement.PrivateKey(
                dataRepresentation: blob, authenticationContext: context
            )
            _ = try key.sharedSecretFromKeyAgreement(with: P256.KeyAgreement.PrivateKey().publicKey)
        } catch {
            throw CredentialVaultMoveFailure.keysNotShared
        }
    }

    /// Writes the plan and opens it the way the app does at start. When it does not open, it is taken out again.
    private func adopt(_ plan: CredentialVaultMovePlan) throws {
        let earlier = self.error
        let written = try write(plan)
        do {
            try loadEntries()
            loadConnections()
            guard connections.count == plan.connections.count else { throw CredentialVaultMoveFailure.notLoaded }
        } catch {
            restore(written)
            connections = []
            try? loadEntries()
            self.error = earlier
            throw error
        }
        retryPoll()
    }

    /// Writes every item; when one fails, the ones already written are put back as they were.
    private func write(_ plan: CredentialVaultMovePlan) throws -> [Written] {
        var written: [Written] = []
        do {
            for account in plan.writeOrder {
                guard let data = plan.accounts[account] else { continue }
                let before = try keychain.read(account)
                written.append((account, before))
                try keychain.write(data, to: account)
            }
        } catch {
            restore(written)
            throw error
        }
        return written
    }

    private func restore(_ written: [Written]) {
        for item in written.reversed() {
            if let before = item.before {
                try? keychain.write(before, to: item.account)
            } else {
                try? keychain.remove(item.account)
            }
        }
    }
}

@available(iOS 17.0, *)
extension VaultModel {
    fileprivate static func moveMessage(for error: Error) -> String {
        switch error {
        case CredentialVaultMoveFailure.vaultInUse:
            return "Harness Vault is already set up on this iPhone, so nothing was moved."
        case CredentialVaultMoveFailure.keysNotShared:
            return "This iPhone can’t share the Credential Vault keys with Harness."
        case CredentialVaultMoveFailure.notLoaded:
            return "Harness couldn’t open the moved Vault, so it took it out again. Credential Vault is unchanged."
        case CredentialVaultMoveError.nothingToMove:
            return "Credential Vault has nothing to move on this iPhone."
        case CredentialVaultMoveError.noLinkedComputer:
            return "Credential Vault isn’t linked to a computer on this iPhone, so there is nothing to move."
        case CredentialVaultMoveError.unreadable:
            return "Harness couldn’t read what Credential Vault saved. Nothing was moved."
        default:
            return message(for: error)
        }
    }
}
