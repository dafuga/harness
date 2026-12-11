import Foundation
import Security

enum KeychainOp: String {
    case set
    case get
    case has
    case delete
}

func fail(_ message: String, _ code: Int32 = 1) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(code)
}

let args = CommandLine.arguments
guard args.count == 4, let op = KeychainOp(rawValue: args[1]) else {
    fail("Usage: mythos-keychain <set|get|has|delete> <service> <account>", 64)
}

let service = args[2]
let account = args[3]
guard !service.isEmpty, !account.isEmpty else {
    fail("Service and account are required.", 64)
}

let baseQuery: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: service,
    kSecAttrAccount as String: account,
]

switch op {
case .set:
    var raw = FileHandle.standardInput.readDataToEndOfFile()
    guard raw.count <= 8_192 else {
        raw.resetBytes(in: 0..<raw.count)
        fail("Secret exceeds size limit.", 1)
    }
    var trimmed = raw
    while let last = trimmed.last, last == 0x0A || last == 0x0D {
        trimmed.removeLast()
    }
    raw.resetBytes(in: 0..<raw.count)
    guard !trimmed.isEmpty else {
        fail("Secret input is empty.", 1)
    }
    SecItemDelete(baseQuery as CFDictionary)
    var addQuery = baseQuery
    addQuery[kSecValueData as String] = trimmed
    addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
    let status = SecItemAdd(addQuery as CFDictionary, nil)
    trimmed.resetBytes(in: 0..<trimmed.count)
    if status != errSecSuccess {
        fail("Keychain write failed (\(status)).", 1)
    }
case .get:
    var query = baseQuery
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecItemNotFound { exit(2) }
    guard status == errSecSuccess, var data = result as? Data else {
        fail("Keychain read failed (\(status)).", 1)
    }
    FileHandle.standardOutput.write(data)
    data.resetBytes(in: 0..<data.count)
case .has:
    var query = baseQuery
    query[kSecReturnAttributes as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecItemNotFound { exit(2) }
    if status != errSecSuccess {
        fail("Keychain lookup failed (\(status)).", 1)
    }
case .delete:
    let status = SecItemDelete(baseQuery as CFDictionary)
    if status != errSecSuccess && status != errSecItemNotFound {
        fail("Keychain delete failed (\(status)).", 1)
    }
}
