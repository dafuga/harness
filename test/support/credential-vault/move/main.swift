import CryptoKit
import Foundation

/// Checks the plan for moving the standalone Credential Vault app's items into the Harness Vault.
/// Every key and login here is made-up bytes; the names and shapes are the standalone app's own.
let boxOrigin = "https://cb.novaylo.com"
let macOrigin = "https://cb-mac.novaylo.com"
var failures: [String] = []

func expect(_ condition: Bool, _ name: String) {
    if !condition { failures.append(name) }
}

func bytes(_ value: UInt8) -> Data { Data(repeating: value, count: 24) }

func digest(_ origin: String) -> String {
    SHA256.hash(data: Data(origin.utf8)).map { String(format: "%02x", $0) }.joined()
}

/// A key's name in the Harness Vault, worked out here without the planner.
func account(_ key: String, _ machine: String, _ origin: String) -> String {
    "\(key)-\(machine)-\(digest(origin))"
}

func json(_ value: Any) -> Data {
    (try? JSONSerialization.data(withJSONObject: value)) ?? Data()
}

func settings(_ origin: String, _ deviceID: String) -> [String: Any] {
    ["origin": origin, "deviceID": deviceID, "role": "approver"]
}

func stored(_ origin: String, _ deviceID: String, plainKeys: Bool) -> [String: Any] {
    ["configuration": settings(origin, deviceID), "usesLegacyKeys": plainKeys]
}

func paired(_ title: String, _ origin: String, _ deviceID: String) -> [String: Any] {
    ["machine": ["rawValue": "paired-\(digest(origin))", "title": title, "origin": origin],
     "stored": stored(origin, deviceID, plainKeys: false)]
}

func plan(_ snapshot: [String: Data]) -> CredentialVaultMovePlan? {
    try? CredentialVaultMove.plan(from: snapshot)
}

func refusal(_ snapshot: [String: Data]) -> CredentialVaultMoveError? {
    do {
        _ = try CredentialVaultMove.plan(from: snapshot)
        return nil
    } catch {
        return error as? CredentialVaultMoveError
    }
}

/// The computers the Harness Vault would load from a plan, decoded and checked with its own types.
func moved(_ plan: CredentialVaultMovePlan?) -> [PairedBrokerConnection] {
    guard let data = plan?.accounts[PairedBrokerConnection.keychainAccount],
          let list = try? JSONDecoder().decode([PairedBrokerConnection].self, from: data),
          list.allSatisfy({ (try? $0.stored.configuration.validate()) != nil }) else { return [] }
    return list
}

func shown(_ plan: CredentialVaultMovePlan?) -> [String] {
    (plan?.connections ?? []).map { "\($0.title)|\($0.origin)|\($0.deviceID)" }
}

verifyPairedComputer()
verifyStoredBuiltInComputer()
verifyBuiltInDefaults()
verifyFirstSingleConnection()
verifyRefusals()
verifyAllowlist()
for failure in failures { FileHandle.standardError.write(Data("failed: \(failure)\n".utf8)) }
exit(failures.isEmpty ? 0 : 2)
