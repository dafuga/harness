import Foundation

/// The standalone Credential Vault app's stored shapes, mirrored field for field so that an item
/// is read exactly as that app reads it. The Harness Vault's own types are not used here: they
/// have no built-in computers and no plain key names.
enum LegacyVaultRole: String, Codable {
    case approver
    case recovery
}

struct LegacyVaultMachine: Codable, Equatable {
    let rawValue: String
    let title: String
    let origin: String

    static let box = Self(rawValue: "box", title: "Grok Box", origin: "https://cb.novaylo.com")
    static let mac = Self(rawValue: "mac", title: "Primary Mac", origin: "https://cb-mac.novaylo.com")
    static let builtIn = [box, mac]

    var isBuiltIn: Bool { Self.builtIn.contains { $0.rawValue == rawValue } }
    var storedAccount: String { LegacyVaultConnections.storedPrefix + rawValue }

    /// The built-in computer that the app's first, single connection belonged to.
    static func firstSite(for origin: String) -> Self {
        endpoint(of: origin) == endpoint(of: mac.origin) ? mac : box
    }

    static func endpoint(of origin: String) -> String? {
        guard let url = try? BrokerProtocol.origin(origin), let host = url.host else { return nil }
        return "\(host.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "."))):\(url.port ?? 443)"
    }
}

struct LegacyVaultConfiguration: Codable, Equatable {
    var origin: String
    var deviceID = "daniel-iphone"
    var role = LegacyVaultRole.approver

    var isValid: Bool {
        (try? BrokerProtocol.origin(origin)) != nil && BrokerProtocol.validDeviceID(deviceID)
    }
}

struct LegacyVaultStored: Codable {
    let configuration: LegacyVaultConfiguration
    /// The keys are kept under their plain names, from when the app knew a single computer.
    var usesLegacyKeys = false
}

struct LegacyVaultPaired: Codable {
    let machine: LegacyVaultMachine
    let stored: LegacyVaultStored
}

/// One computer as the standalone app would open it.
struct LegacyVaultConnection {
    /// The Harness Vault's stored shape of a linked computer: the same fields, without the plain-key mark.
    struct Moved: Encodable {
        struct Stored: Encodable {
            let configuration: LegacyVaultConfiguration
        }

        let machine: LegacyVaultMachine
        let stored: Stored
    }

    let machine: LegacyVaultMachine
    let stored: LegacyVaultStored

    var moved: Moved { Moved(machine: machine, stored: .init(configuration: stored.configuration)) }

    var shown: CredentialVaultMovePlan.Connection {
        .init(title: machine.title, origin: stored.configuration.origin, deviceID: stored.configuration.deviceID,
              signingKeyAccount: harnessAccount(CredentialVaultMove.signingKey))
    }

    /// Where the standalone app keeps this computer's key.
    func standaloneAccount(_ key: String) -> String {
        stored.usesLegacyKeys ? key : harnessAccount(key)
    }

    /// Where the Harness Vault keeps it: always named after the computer and its address.
    func harnessAccount(_ key: String) -> String {
        let originHash = BrokerProtocol.fingerprint(Data(stored.configuration.origin.utf8))
        return "\(key)-\(machine.rawValue)-\(originHash)"
    }
}
