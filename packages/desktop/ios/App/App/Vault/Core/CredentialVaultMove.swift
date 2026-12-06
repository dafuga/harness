import Foundation

/// What to write into the Harness Vault so that it carries on as the standalone Credential Vault
/// app: the same linked computers, the same device keys and the same saved logins.
public struct CredentialVaultMovePlan {
    /// A linked computer that moves, as it is shown to the person.
    public struct Connection: Equatable {
        public let title: String
        public let origin: String
        public let deviceID: String
        /// Where this computer's signing key lands in the Harness Vault.
        public let signingKeyAccount: String
    }

    /// Every item to write, by its name in the Harness Vault. Nothing else is ever written.
    public let accounts: [String: Data]
    public let connections: [Connection]

    /// Keys first, saved logins next and the linked computers last: until the last item is
    /// written the Harness Vault still has no computer and the move can be started again.
    public var writeOrder: [String] {
        let last = [CredentialVaultMove.vaultAccount, CredentialVaultMove.connectionsAccount]
        return accounts.keys.filter { !last.contains($0) }.sorted() + last.filter { accounts[$0] != nil }
    }
}

/// Why nothing can be moved.
public enum CredentialVaultMoveError: Error, Equatable {
    /// The standalone app keeps nothing on this iPhone.
    case nothingToMove
    /// No computer of the standalone app has a signing key, so none would accept this iPhone.
    case noLinkedComputer
    /// An item the standalone app itself could not open. Its name is not a secret.
    case unreadable(account: String)
}

/// Plans the move from the standalone Credential Vault app. It only reads a snapshot of that
/// app's items and decides what the Harness Vault should hold; it touches no storage itself.
public enum CredentialVaultMove {
    static let vaultAccount = "encrypted-vault"
    static let entryKeyAccount = "entry-agreement-key"
    static let connectionsAccount = "broker-paired-connections"
    static let signingKey = "device-signing-key"
    /// The keys each computer has of its own; the signing key is the one a computer checks.
    static let connectionKeys = [signingKey, "backup-agreement-key", "import-agreement-key"]
    /// Items both apps keep under the same name and in the same format.
    static let sharedAccounts = [vaultAccount, entryKeyAccount, "backup-generation"]

    /// Whether the move needs this item of the standalone app at all; others are never read.
    public static func reads(_ account: String) -> Bool {
        let named = sharedAccounts + [connectionsAccount, LegacyVaultConnections.settingsAccount]
        let prefixes = connectionKeys + [LegacyVaultConnections.storedPrefix]
        return named.contains(account) || prefixes.contains { account.hasPrefix($0) }
    }

    public static func plan(from snapshot: [String: Data]) throws -> CredentialVaultMovePlan {
        guard !snapshot.isEmpty else { throw CredentialVaultMoveError.nothingToMove }
        if let vault = snapshot[vaultAccount], (try? JSONDecoder().decode(VaultContents.self, from: vault)) == nil {
            throw CredentialVaultMoveError.unreadable(account: vaultAccount)
        }
        let usable = try LegacyVaultConnections.resolve(snapshot).filter {
            snapshot[$0.standaloneAccount(signingKey)] != nil
        }
        guard !usable.isEmpty else { throw CredentialVaultMoveError.noLinkedComputer }
        var accounts: [String: Data] = [:]
        for account in sharedAccounts { accounts[account] = snapshot[account] }
        for connection in usable {
            for key in connectionKeys {
                accounts[connection.harnessAccount(key)] = snapshot[connection.standaloneAccount(key)]
            }
        }
        accounts[connectionsAccount] = try JSONEncoder().encode(usable.map(\.moved))
        return CredentialVaultMovePlan(accounts: accounts, connections: usable.map(\.shown))
    }
}
