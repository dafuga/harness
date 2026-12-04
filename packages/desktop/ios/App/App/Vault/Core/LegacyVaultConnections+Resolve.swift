import Foundation

/// Works out the standalone app's computers from its stored items, by that app's own rules: two
/// built-in computers that are always there, then the ones linked by QR code.
///
/// Where the standalone app reports an item it cannot open, the move is refused instead of
/// guessing; where that app silently ignores one, it is ignored here too.
enum LegacyVaultConnections {
    /// The first, single connection of the standalone app, from before it knew two computers.
    static let settingsAccount = "broker-settings"
    static let storedPrefix = "broker-connection-"

    static func resolve(_ snapshot: [String: Data]) throws -> [LegacyVaultConnection] {
        let first = firstConnection(snapshot)
        var connections = try LegacyVaultMachine.builtIn.map { machine in
            try stored(machine, in: snapshot) ?? LegacyVaultConnection(machine: machine, stored: .init(
                configuration: defaults(for: machine, first: first),
                usesLegacyKeys: machine == first.map { LegacyVaultMachine.firstSite(for: $0.origin) } ?? .box
            ))
        }
        for item in try paired(snapshot) where !item.machine.isBuiltIn {
            guard item.stored.configuration.isValid else {
                throw CredentialVaultMoveError.unreadable(account: CredentialVaultMove.connectionsAccount)
            }
            let endpoint = LegacyVaultMachine.endpoint(of: item.stored.configuration.origin)
            let known = connections.contains {
                $0.machine.rawValue == item.machine.rawValue
                    || LegacyVaultMachine.endpoint(of: $0.stored.configuration.origin) == endpoint
            }
            if !known { connections.append(LegacyVaultConnection(machine: item.machine, stored: item.stored)) }
        }
        return connections
    }

    /// Unreadable or invalid first settings count as none, as in the standalone app.
    private static func firstConnection(_ snapshot: [String: Data]) -> LegacyVaultConfiguration? {
        guard let data = snapshot[settingsAccount],
              let settings = try? JSONDecoder().decode(LegacyVaultConfiguration.self, from: data),
              settings.isValid else { return nil }
        return settings
    }

    /// What a built-in computer is opened with when it was never saved.
    private static func defaults(
        for machine: LegacyVaultMachine, first: LegacyVaultConfiguration?
    ) -> LegacyVaultConfiguration {
        let firstMachine = first.map { LegacyVaultMachine.firstSite(for: $0.origin) }
        var defaults = LegacyVaultConfiguration(origin: machine.origin)
        if let first {
            defaults.role = first.role
            if machine == firstMachine { defaults = first }
        }
        if machine == .mac, machine != firstMachine {
            let baseID = first?.deviceID ?? defaults.deviceID
            defaults.deviceID = String(baseID.prefix(44)) + "-mac"
        } else if machine == .box, firstMachine == .mac, defaults.deviceID == first?.deviceID {
            defaults.deviceID += "-box"
        }
        return defaults
    }

    private static func stored(
        _ machine: LegacyVaultMachine, in snapshot: [String: Data]
    ) throws -> LegacyVaultConnection? {
        guard let data = snapshot[machine.storedAccount] else { return nil }
        guard let saved = try? JSONDecoder().decode(LegacyVaultStored.self, from: data),
              saved.configuration.isValid else {
            throw CredentialVaultMoveError.unreadable(account: machine.storedAccount)
        }
        return LegacyVaultConnection(machine: machine, stored: saved)
    }

    private static func paired(_ snapshot: [String: Data]) throws -> [LegacyVaultPaired] {
        guard let data = snapshot[CredentialVaultMove.connectionsAccount] else { return [] }
        guard let list = try? JSONDecoder().decode([LegacyVaultPaired].self, from: data) else {
            throw CredentialVaultMoveError.unreadable(account: CredentialVaultMove.connectionsAccount)
        }
        return list
    }
}
