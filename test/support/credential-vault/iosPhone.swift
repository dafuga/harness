import CryptoKit
import Foundation

private struct Command: Decodable {
    let origin: String
    let deviceId: String
    let nonce: String
    let expiresAt: Int64
    let request: VaultApprovalRequest?
    let decision: String?
    let offerReply: BrokerClient.PrivateOfferReply?
    let executorKey: String?
    let privateRequest: PrivateRequest?

    struct PrivateRequest: Decodable {
        let path: String
        let payload: String
    }

    var challenge: VaultDeviceChallenge {
        VaultDeviceChallenge(origin: origin, deviceId: deviceId, nonce: nonce, expiresAt: expiresAt)
    }

    func proof(sign: VaultApprovalCrypto.Sign, decisionSign: VaultApprovalCrypto.Sign) throws -> VaultDeviceProof {
        if let privateRequest {
            guard let path = BrokerPath(rawValue: privateRequest.path),
                  path == .privateBrowserChallenge || path == .privateBrowserOffer || path == .privateBrowserSubmit else {
                throw BrokerError.invalidRequest
            }
            let payload = try BrokerProtocol.decode(privateRequest.payload)
            if path == .privateBrowserSubmit && decision == "deny" {
                return try privateProof(path, payload: payload, sign: decisionSign)
            }
            return try privateProof(path, payload: payload, sign: sign)
        }
        if let offerReply {
            guard let executorKey else { throw BrokerError.invalidRequest }
            let pins = PrivateBrowserExecutorPins.validated(["HarnessMB2BrowserPublicKey": executorKey])
            let trusted = offerReply.offer?.profileRequest == true ? pins[origin] : executorKey
            let pinned = try offerReply.verified(origin: origin, deviceID: deviceId, executorKey: trusted)
            guard let privateOffer = pinned else { throw BrokerError.invalidRequest }
            let now = Int64(Date().timeIntervalSince1970 * 1_000)
            let payload = if decision == "deny" {
                try privateOffer.refusal()
            } else if privateOffer.profileRequest {
                try privateOffer.sealProfile(now: now) { syntheticProfileKey }
            } else if privateOffer.action == "fill-card" || privateOffer.field == "payment-details" {
                try syntheticCardPayload(privateOffer, broker: origin, now: now)
            } else if privateOffer.fields == nil {
                try privateOffer.seal("7", now: now)
            } else {
                try privateOffer.seal(privateOffer.fieldNames.indices.map { String($0 + 7) }, now: now)
            }
            return try privateProof(.privateBrowserSubmit, payload: payload, sign: decisionSign)
        }
        guard let request = request else {
            return try VaultApprovalCrypto.queue(challenge, now: Int64(Date().timeIntervalSince1970 * 1000), sign: sign)
        }
        let intent: VaultApprovalIntent
        switch decision {
        case "password": intent = .browser(password: "synthetic-ios-password")
        case "token": intent = .apiToken("synthetic-ios-api-token")
        case "grant": intent = .deviceGrant
        case "generate-password": intent = .generatePassword
        case "deny": intent = .deny
        default: throw VaultApprovalFailure.payload
        }
        return try VaultApprovalCrypto.decision(request, intent: intent, at: challenge, sign: decisionSign)
    }

    private func privateProof(
        _ path: BrokerPath, payload: Data, sign: VaultApprovalCrypto.Sign
    ) throws -> VaultDeviceProof {
        let proof = BrokerProtocol.signingInput(
            for: .init(origin: origin, deviceID: deviceId), path: path, nonce: nonce, payload: payload
        )
        return VaultDeviceProof(
            deviceId: deviceId, nonce: nonce, payload: BrokerProtocol.base64url(payload),
            signature: BrokerProtocol.base64url(try sign(proof))
        )
    }
}

/// Stands in for the Secure Enclave's wrapped profile key. It never leaves this process unsealed.
private let syntheticProfileKey = Data((0..<32).map { _ in UInt8.random(in: 0...255) })

@main
enum TestPhone {
    static func main() {
        if CommandLine.arguments.dropFirst().first == "verify-profile" {
            exit((try? verifyProfileUnlock()) == true ? 0 : 2)
        }
        if CommandLine.arguments.dropFirst().first == "verify-card" {
            exit((try? verifyCard()) == true ? 0 : 2)
        }
        if CommandLine.arguments.count == 2 {
            exit((try? verifyLegacyAdd(CommandLine.arguments[1])) == true ? 0 : 2)
        }
        let key = P256.Signing.PrivateKey()
        let decisionKey = P256.Signing.PrivateKey()
        send([
            "signingKey": RemoteCoding.base64url(key.publicKey.x963Representation),
            "decisionKey": RemoteCoding.base64url(decisionKey.publicKey.x963Representation)
        ])
        var signIn = TestSignIn(key: key, decision: decisionKey)
        while let line = readLine() {
            do {
                if let step = try TestSignIn.step(line) {
                    print(try signIn.answer(step))
                    fflush(stdout)
                    continue
                }
                let command = try JSONDecoder().decode(Command.self, from: Data(line.utf8))
                let proof = try command.proof(
                    sign: { try key.signature(for: $0).rawRepresentation },
                    decisionSign: { try decisionKey.signature(for: $0).rawRepresentation }
                )
                send(proof)
            } catch {
                send(["error": "Native Vault refused the request."])
            }
        }
    }

    private static func send<T: Encodable>(_ value: T) {
        guard let bytes = try? JSONEncoder().encode(value) else { exit(2) }
        print(String(decoding: bytes, as: UTF8.self))
        fflush(stdout)
    }
}

private func syntheticCardPayload(_ offer: PrivateBrowserOffer, broker: String, now: Int64) throws -> Data {
    guard offer.permitsPayPalCard(broker: broker, now: now) else { throw BrokerError.invalidRequest }
    let key = P256.KeyAgreement.PrivateKey()
    let card = VaultCard(number: String(repeating: "4", count: 16), month: "09",
                         year: "2099", verificationCode: "123")
    let stored = try card.seal(to: key.publicKey)
    return try offer.sealCard(stored, now: now) { try key.sharedSecretFromKeyAgreement(with: $0) }
}

private func verifyCard() throws -> Bool {
    let key = P256.KeyAgreement.PrivateKey()
    let other = P256.KeyAgreement.PrivateKey()
    let digits = String(repeating: "4", count: 16)
    let card = VaultCard(number: digits, month: "09", year: "2099", verificationCode: "123")
    let bytes = try card.seal(to: key.publicKey)
    let opened = try VaultCard.open(bytes) { try key.sharedSecretFromKeyAgreement(with: $0) }
    var corrupt = bytes
    corrupt[corrupt.count - 1] ^= 1
    let invalid = VaultCard(number: digits, month: "13", year: "2099", verificationCode: "xxx")
    return opened == card && bytes.range(of: Data(digits.utf8)) == nil
        && (try? VaultCard.open(bytes) { try other.sharedSecretFromKeyAgreement(with: $0) }) == nil
        && (try? VaultCard.open(corrupt) { try key.sharedSecretFromKeyAgreement(with: $0) }) == nil
        && (try? invalid.seal(to: key.publicKey)) == nil
        && (try? JSONDecoder().decode(VaultContents.self, from: bytes)) == nil
        && (try? JSONDecoder().decode(VaultEntry.self, from: bytes)) == nil
}

private func verifyBrowserPin() -> Bool {
    let setting = "HarnessMB2BrowserPublicKey"
    let pin = BrokerProtocol.base64url(P256.Signing.PrivateKey().publicKey.x963Representation)
    let invalidPoint = BrokerProtocol.base64url(Data(repeating: 0, count: 65))
    let invalid: [[String: Any]] = [
        [:], [setting: 1], [setting: ""], [setting: "$(HARNESS_MB2_BROWSER_PUBLIC_KEY)"],
        [setting: pin + "="], [setting: invalidPoint]
    ]
    let primary = "HarnessPrimaryBrowserPublicKey"
    let second = BrokerProtocol.base64url(P256.Signing.PrivateKey().publicKey.x963Representation)
    let pins = PrivateBrowserExecutorPins.validated
    return invalid.allSatisfy { pins($0).isEmpty && pins([primary: $0[setting] as Any]).isEmpty }
        && pins([primary: second]) == ["https://pb-mac.novaylo.com": second]
        && pins([primary: pin, setting: pin]).isEmpty
        && pins([primary: second, setting: pin]) == [
            "https://pb-mac.novaylo.com": second, "https://pb-mb2.novaylo.com": pin
        ]
        && PrivateBrowserExecutorPins.validated([setting: pin]) == ["https://pb-mb2.novaylo.com": pin]
}

private func verifyProfileUnlock() throws -> Bool {
    guard verifyBrowserPin() else { return false }
    let profile = "harness-browser-google-slack"
    let runner = Curve25519.KeyAgreement.PrivateKey().publicKey.rawRepresentation
    let key = try BrokerProtocol.random32Bytes()
    var request: [String: Any] = [
        "origin": "https://profile.harness.invalid", "executor": profile, "tabId": profile,
        "field": "profile-key", "action": "unlock-profile", "requestId": UUID().uuidString.lowercased(),
        "recipeDigest": BrokerProtocol.fingerprint(Data("unlock-profile/v1/\(profile)".utf8)),
        "runnerPublicKey": BrokerProtocol.base64url(runner),
        "runnerFingerprint": BrokerProtocol.fingerprint(runner), "expiresAt": 61_000
    ]
    var accesses = 0
    func deliver() throws -> Data {
        let offer = try JSONDecoder().decode(PrivateBrowserOffer.self, from: JSONSerialization.data(withJSONObject: request))
        return try offer.sealProfile(now: 1_000) {
            accesses += 1
            return key
        }
    }
    let payload = try deliver()
    guard !payload.isEmpty, payload.range(of: Data(BrokerProtocol.base64url(key).utf8)) == nil else { return false }
    let changes: [(String, Any)] = [
        ("origin", "https://other.test"), ("field", "password"), ("action", "fill-card"),
        ("fields", ["profile-key", "password"]), ("executor", "other"), ("tabId", "other"),
        ("recipeDigest", String(repeating: "f", count: 64)), ("expiresAt", 1_000), ("expiresAt", 61_001),
        ("runnerFingerprint", String(repeating: "a", count: 64))
    ]
    for (name, value) in changes {
        let previous = request.updateValue(value, forKey: name)
        guard (try? deliver()) == nil else { return false }
        request[name] = previous
    }
    func mayReopen() throws -> Bool {
        try JSONDecoder().decode(PrivateBrowserOffer.self, from: JSONSerialization.data(withJSONObject: request)).mayReopen
    }
    func recipe(_ text: String) -> String { BrokerProtocol.fingerprint(Data("\(text)/\(profile)".utf8)) }
    guard try !mayReopen() else { return false }
    request["recipeDigest"] = recipe("unlock-profile/v3")
    guard try !mayReopen(), (try? deliver()) == nil else { return false }
    request["recipeDigest"] = recipe("unlock-profile/v2")
    guard try mayReopen(), try !deliver().isEmpty else { return false }
    return accesses == 2
}
