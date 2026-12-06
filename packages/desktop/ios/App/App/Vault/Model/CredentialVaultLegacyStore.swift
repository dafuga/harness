import Foundation
import Security

/// What the standalone Credential Vault app keeps on this iPhone, for reading only. Both apps
/// come from the same developer team and Harness is allowed into that app's storage group, so
/// its items can be found here; nothing in this type changes or removes one.
@available(iOS 17.0, *)
struct CredentialVaultLegacyStore {
    private let service = "com.dafuga.credential-broker-ios.vault.v1"

    /// Whether that app keeps anything the move would use. Asks for no Face ID and opens no item.
    var hasItems: Bool {
        (try? accounts())?.contains(where: CredentialVaultMove.reads) ?? false
    }

    /// The contents of the items the move uses, by name. Other items are not opened.
    func snapshot() throws -> [String: Data] {
        var snapshot: [String: Data] = [:]
        for account in try accounts() where CredentialVaultMove.reads(account) {
            snapshot[account] = try read(account)
        }
        return snapshot
    }

    /// The names of that app's items. No storage group is named, so every group this app may use is searched.
    private func accounts() throws -> [String] {
        var query = attributes()
        query[kSecReturnAttributes as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitAll
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecItemNotFound { return [] }
        guard status == errSecSuccess, let items = found as? [[String: Any]] else {
            throw DeviceVaultError.keychain(status)
        }
        return items.compactMap { $0[kSecAttrAccount as String] as? String }
    }

    /// One item at a time: a search for all items may not return their contents.
    private func read(_ account: String) throws -> Data? {
        var query = attributes()
        query[kSecAttrAccount as String] = account
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data else {
            throw DeviceVaultError.keychain(status)
        }
        return data
    }

    private func attributes() -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrSynchronizable as String: false,
            kSecUseDataProtectionKeychain as String: true,
        ]
    }
}
