import CryptoKit
import Foundation
import LocalAuthentication
import Security

@available(iOS 17.0, *)
@MainActor
struct DeviceKeys {
    enum Agreement: String {
        case vault = "entry-agreement-key"
        case profile = "protected-profile-key"
        case card = "device-card-agreement-key"
        case backup = "backup-agreement-key"
        case passwordImport = "import-agreement-key"
    }

    let keychain: Keychain

    func authenticate(_ reason: String) async throws -> LAContext {
        let context = LAContext()
        context.localizedFallbackTitle = ""
        context.touchIDAuthenticationAllowableReuseDuration = 0
        let nativeMac = ProcessInfo.processInfo.isiOSAppOnMac || ProcessInfo.processInfo.isMacCatalystApp
        guard SecureEnclave.isAvailable,
              context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil),
              context.biometryType == (nativeMac ? .touchID : .faceID) else {
            throw DeviceVaultError.faceIDUnavailable
        }
        guard try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason) else {
            throw DeviceVaultError.authentication
        }
        return context
    }

    func agreement(
        _ purpose: Agreement, context: LAContext, at connection: BrokerConnection? = nil
    ) throws -> SecureEnclave.P256.KeyAgreement.PrivateKey {
        let account = connection?.keyAccount(purpose.rawValue) ?? purpose.rawValue
        guard let blob = try keychain.read(account) else { throw DeviceVaultError.missingKey }
        return try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: blob, authenticationContext: context)
    }

    func agreementPublicKey(
        _ purpose: Agreement, context: LAContext, create: Bool, at connection: BrokerConnection? = nil
    ) throws -> P256.KeyAgreement.PublicKey {
        let account = connection?.keyAccount(purpose.rawValue) ?? purpose.rawValue
        if try keychain.read(account) != nil {
            return try agreement(purpose, context: context, at: connection).publicKey
        }
        guard create else { throw DeviceVaultError.missingKey }
        let key = try SecureEnclave.P256.KeyAgreement.PrivateKey(
            accessControl: accessControl([.privateKeyUsage, .biometryCurrentSet]),
            authenticationContext: context
        )
        try keychain.write(key.dataRepresentation, to: account)
        return key.publicKey
    }

    /// Wrap the profile key independently for each paired broker, device and container.
    func profileKey(_ offer: PrivateBrowserOffer, at connection: BrokerConnection, context: LAContext) throws -> Data {
        let namespace = connection.keyAccount("profile-v1-\(connection.configuration.deviceID)-\(offer.executor)")
        let aad = Data(namespace.utf8)
        let record = try keychain.read(namespace)
        if let record {
            let box = try JSONDecoder().decode(DeviceBox.self, from: record)
            let key = try agreement(.profile, context: context, at: connection)
            return try box.open(aad: aad) { try key.sharedSecretFromKeyAgreement(with: $0) }
        }
        let recipient = try agreementPublicKey(.profile, context: context, create: true, at: connection)
        var bytes = try BrokerProtocol.random32Bytes()
        defer { bytes.resetBytes(in: bytes.startIndex..<bytes.endIndex) }
        let box = try DeviceBox.seal(bytes, to: recipient, aad: aad)
        let key = try agreement(.profile, context: context, at: connection)
        let unlocked = try box.open(aad: aad) { try key.sharedSecretFromKeyAgreement(with: $0) }
        try keychain.write(JSONEncoder().encode(box), to: namespace)
        return unlocked
    }

    func signingKey(for connection: BrokerConnection, create: Bool = false) throws
        -> SecureEnclave.P256.Signing.PrivateKey {
        let account = connection.keyAccount("device-signing-key")
        if let blob = try keychain.read(account) {
            return try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: blob)
        }
        guard create else { throw DeviceVaultError.missingKey }
        // Background polling and challenge requests use this non-biometric key only.
        let key = try SecureEnclave.P256.Signing.PrivateKey(accessControl: accessControl(.privateKeyUsage))
        try keychain.write(key.dataRepresentation, to: account)
        return key
    }
}

@available(iOS 17.0, *)
extension DeviceKeys {
    /// Set only after the broker accepted the decision key; a stored key alone proves nothing.
    func isDecisionKeyConfirmed(for connection: BrokerConnection) throws -> Bool {
        try keychain.read(connection.keyAccount("decision-key-confirmed")) != nil
    }

    func confirmDecisionKey(for connection: BrokerConnection) throws {
        try keychain.write(Data([1]), to: connection.keyAccount("decision-key-confirmed"))
    }

    func decisionSigningKey(
        for connection: BrokerConnection, context: LAContext, create: Bool = false
    ) throws -> SecureEnclave.P256.Signing.PrivateKey {
        let account = connection.keyAccount("decision-signing-key")
        if let blob = try keychain.read(account) {
            return try SecureEnclave.P256.Signing.PrivateKey(
                dataRepresentation: blob, authenticationContext: context
            )
        }
        guard create else { throw DeviceVaultError.missingKey }
        let key = try SecureEnclave.P256.Signing.PrivateKey(
            accessControl: accessControl([.privateKeyUsage, .biometryCurrentSet]),
            authenticationContext: context
        )
        try keychain.write(key.dataRepresentation, to: account)
        return key
    }

    private func accessControl(_ flags: SecAccessControlCreateFlags) throws -> SecAccessControl {
        #if targetEnvironment(simulator)
        // The Simulator matches Face ID in LAContext but cannot bind the key to a hardware
        // enrollment set. Only the isolated TEST run uses simulated key storage.
        let flags: SecAccessControlCreateFlags = ProtectedLive.enabled ? .privateKeyUsage : flags
        #endif
        var error: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(
            nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, flags, &error
        ) else {
            if let error { throw error.takeRetainedValue() }
            throw DeviceVaultError.authentication
        }
        return access
    }
}
