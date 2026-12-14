import CryptoKit
import Foundation

/// Drives the iPhone app's own Google sign-in sources one step at a time.
struct TestSignIn {
    struct Step: Decodable {
        struct Start: Decodable { let origin: String; let deviceId: String }
        struct Return: Decodable { let callback: URL }
        struct Token: Decodable { let reply: String }

        let signInStart: Start?
        let signInReturn: Return?
        let signInToken: Token?
    }

    let key: P256.Signing.PrivateKey
    private var signIn: PhoneSignIn?

    let decision: P256.Signing.PrivateKey
    init(key: P256.Signing.PrivateKey, decision: P256.Signing.PrivateKey) {
        self.key = key
        self.decision = decision
    }

    static func step(_ line: String) throws -> Step? {
        let step = try JSONDecoder().decode(Step.self, from: Data(line.utf8))
        return step.signInStart == nil && step.signInReturn == nil && step.signInToken == nil ? nil : step
    }

    mutating func answer(_ step: Step) throws -> String {
        if let start = step.signInStart {
            let started = try PhoneSignIn(
                origin: start.origin, deviceID: start.deviceId, publicKey: key.publicKey.x963Representation,
                decisionPublicKey: decision.publicKey.x963Representation
            )
            signIn = started
            return try text(["authorizationUrl": started.authorizationURL().absoluteString])
        }
        guard let signIn else { throw BrokerError.invalidRequest }
        if let returned = step.signInReturn {
            let request = try signIn.tokenRequest(returned: returned.callback)
            return try text([
                "url": request.url?.absoluteString ?? "", "method": request.httpMethod ?? "",
                "contentType": request.value(forHTTPHeaderField: "Content-Type") ?? "",
                "body": String(decoding: request.httpBody ?? Data(), as: UTF8.self)
            ])
        }
        guard let reply = step.signInToken?.reply else { throw BrokerError.invalidRequest }
        let binding = try signIn.binding(
            tokenReply: Data(reply.utf8), sign: { try key.signature(for: $0).rawRepresentation },
            decisionSign: { try decision.signature(for: $0).rawRepresentation }
        )
        return try text(binding)
    }

    private func text(_ value: some Encodable) throws -> String {
        String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
    }
}
