import Foundation
import Security

/// Dedicated storage for private-browser viewer pairings and first-use code confirmation.
/// Kept separate from `RemoteVault` so viewing a browser never disturbs the primary computer link.
protocol PrivateBrowserViewerVault {
    func load(account: String, hostId: String) -> RemoteRecord?
    func save(_ record: RemoteRecord, account: String, hostId: String) throws
    func wipe(account: String, hostId: String)
    func knowsShownCode(account: String, hostId: String) -> Bool
    func markShownCode(account: String, hostId: String)
}

/// Device-only Keychain store for private-browser viewer credentials and code-shown flags.
struct PrivateBrowserViewerKeychain: PrivateBrowserViewerVault {
    private let service = "com.dafuga.harness.remote.browser-viewer"

    private func query(key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecAttrSynchronizable as String: false
        ]
    }

    private func accountKey(_ prefix: String, account: String, hostId: String) -> String {
        let digest = RemoteCoding.hex(RemoteCoding.sha256(Data(account.utf8))).prefix(24)
        return "\(prefix)-\(digest)-\(hostId)"
    }

    private func readData(key: String) -> Data? {
        var q = query(key: key)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess else { return nil }
        return item as? Data
    }

    private func writeData(_ data: Data, key: String) -> OSStatus {
        let q = query(key: key)
        SecItemDelete(q as CFDictionary)
        var item = q
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil)
    }

    func load(account: String, hostId: String) -> RemoteRecord? {
        let key = accountKey("browser-viewer", account: account, hostId: hostId)
        guard let data = readData(key: key) else { return nil }
        return try? JSONDecoder().decode(RemoteRecord.self, from: data)
    }

    func save(_ record: RemoteRecord, account: String, hostId: String) throws {
        guard let data = try? JSONEncoder().encode(record) else {
            throw RemoteFailure.failed("This phone could not keep the browser viewer pairing.")
        }
        let key = accountKey("browser-viewer", account: account, hostId: hostId)
        let status = writeData(data, key: key)
        guard status == errSecSuccess else {
            throw RemoteFailure.failed("This phone could not keep the browser viewer pairing (\(status)).")
        }
    }

    func wipe(account: String, hostId: String) {
        let key = accountKey("browser-viewer", account: account, hostId: hostId)
        SecItemDelete(query(key: key) as CFDictionary)
    }

    func knowsShownCode(account: String, hostId: String) -> Bool {
        let key = accountKey("browser-viewer-code", account: account, hostId: hostId)
        return readData(key: key) == Data("1".utf8)
    }

    func markShownCode(account: String, hostId: String) {
        let key = accountKey("browser-viewer-code", account: account, hostId: hostId)
        _ = writeData(Data("1".utf8), key: key)
    }
}
