import Foundation

extension BrokerClient {
    private struct ChallengeRequest: Encodable {
        let path: String
        let expiresAt: Int64
    }
    private struct Challenge: Decodable { let nonce: String; let expiresAt: Int64 }
    private struct Envelope: Encodable {
        let deviceId: String
        let nonce: String
        let payload: String
        let signature: String
    }

    public func submitPairing(_ submission: PairingSubmission, for exchange: PairingExchange) async throws {
        guard exchange.offer.origin == origin,
              exchange.offer.nonce == submission.nonce,
              exchange.phonePublicKey == submission.phonePublicKey else { throw BrokerError.invalidOrigin }
        try exchange.offer.checkExpiry()
        try Task.checkCancellation()
        let response: Acknowledgment = try await post(
            "/v1/device/pair/submit", body: submission
        )
        guard response.ok else { throw BrokerError.malformedResponse }
    }

}

extension BrokerClient {
    private struct DecisionKeyEnrollment: Encodable {
        let decisionKey: String
        let decisionKeySignature: String
    }

    public func enrollDecisionKey(publicKey: Data, sign: Sign, decisionSign: Sign) async throws {
        guard publicKey.count == 65 else { throw BrokerError.invalidDevice }
        let proof = try await challenge(for: .decisionKey, sign: sign)
        let encodedKey = BrokerProtocol.base64url(publicKey)
        let input = BrokerProtocol.decisionKeySigningInput(
            for: .init(origin: origin, deviceID: deviceID), nonce: proof.nonce, decisionKey: encodedKey
        )
        let keySignature = try await decisionSign(input)
        guard keySignature.count == 64 else { throw BrokerError.invalidDevice }
        let payload = try JSONEncoder().encode(DecisionKeyEnrollment(
            decisionKey: encodedKey, decisionKeySignature: BrokerProtocol.base64url(keySignature)
        ))
        let response: Acknowledgment = try await signedPost(.decisionKey, nonce: proof.nonce, payload: payload, sign: sign)
        guard response.ok else { throw BrokerError.malformedResponse }
    }

    func authenticated<Response: Decodable>(
        _ path: BrokerPath, payload: Data, challengeSign: Sign? = nil, sign: Sign
    ) async throws -> Response {
        let proof: Challenge
        if let challengeSign {
            proof = try await challenge(for: path, sign: challengeSign)
        } else {
            proof = try await challenge(for: path, sign: sign)
        }
        return try await signedPost(path, nonce: proof.nonce, payload: payload, sign: sign)
    }

    func acknowledge(
        _ path: BrokerPath, payload: Data, challengeSign: Sign? = nil, sign: Sign
    ) async throws {
        let response: Acknowledgment = try await authenticated(
            path, payload: payload, challengeSign: challengeSign, sign: sign
        )
        guard response.ok else { throw BrokerError.malformedResponse }
    }

    public func verifyEnrollment(sign: Sign) async throws {
        _ = try await challenge(for: .requests, sign: sign)
    }

    private func challenge(for path: BrokerPath, sign: Sign) async throws -> Challenge {
        let nonce = try BrokerProtocol.base64url(BrokerProtocol.random32Bytes())
        let privateBrowser = path == .privateBrowserOffer || path == .privateBrowserSubmit || path == .privateBrowserViewerGrant
        let endpoint: BrokerPath = privateBrowser ? .privateBrowserChallenge : .challenge
        let expiresAt = Int64(Date().timeIntervalSince1970 * 1_000) + (privateBrowser ? 20_000 : 30_000)
        let payload = try JSONEncoder().encode(ChallengeRequest(path: path.rawValue, expiresAt: expiresAt))
        let challenge: Challenge
        do {
            challenge = try await signedPost(endpoint, nonce: nonce, payload: payload, sign: sign)
        } catch BrokerError.http(400) where path == .imports {
            // Brokers that predate imports reject its challenge path with 400.
            throw BrokerError.http(404)
        }
        _ = try BrokerProtocol.decode(challenge.nonce, size: 32)
        guard challenge.expiresAt > 0 else { throw BrokerError.malformedResponse }
        return challenge
    }

    private func signedPost<Response: Decodable>(
        _ path: BrokerPath, nonce: String, payload: Data, sign: Sign
    ) async throws -> Response {
        try Task.checkCancellation()
        let input = BrokerProtocol.signingInput(
            for: .init(origin: origin, deviceID: deviceID), path: path, nonce: nonce, payload: payload
        )
        let signature = try await sign(input)
        if Task.isCancelled { throw UnsentCancellation() }
        guard signature.count == 64 else { throw BrokerError.invalidDevice }
        return try await post(path.rawValue, body: Envelope(
            deviceId: deviceID, nonce: nonce, payload: BrokerProtocol.base64url(payload),
            signature: BrokerProtocol.base64url(signature)
        ))
    }

    func post<Response: Decodable>(_ path: String, body: some Encodable) async throws -> Response {
        guard let url = URL(string: origin + path) else { throw BrokerError.invalidOrigin }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        request.httpShouldHandleCookies = false
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = try JSONEncoder().encode(body)
        // The Vault opens on iOS 17 only; the app itself still installs on older versions.
        guard #available(iOS 15.0, macOS 12.0, *) else { throw BrokerError.transport }
        #if os(iOS)
        if origin == "https://pb-mac.novaylo.com" {
            guard #available(iOS 17.0, *), let body = request.httpBody else { throw BrokerError.transport }
            let data = try await PrimaryBrowserAccess.post(path, body: body)
            return try JSONDecoder().decode(Response.self, from: data)
        }
        #endif
        let (bytes, response) = try await transport.bytes(for: request)
        guard let http = response as? HTTPURLResponse, http.url == url else { throw BrokerError.transport }
        if Self.isAccessGate(http) { throw BrokerError.routeProtected }
        guard http.statusCode == 200 else { throw BrokerError(httpStatus: http.statusCode) }
        guard http.mimeType == "application/json" else { throw BrokerError.malformedResponse }
        var data = Data()
        for try await byte in bytes {
            guard data.count < 512 * 1_024 else { throw BrokerError.malformedResponse }
            data.append(byte)
        }
        return try JSONDecoder().decode(Response.self, from: data)
    }

    private static func isAccessGate(_ response: HTTPURLResponse) -> Bool {
        if (300..<400).contains(response.statusCode),
           let location = response.value(forHTTPHeaderField: "Location"),
           let host = URL(string: location)?.host?.lowercased(),
           host.hasSuffix(".cloudflareaccess.com") { return true }
        return response.mimeType == "text/html" && [200, 401, 403].contains(response.statusCode)
    }
}

/// Chooses the phone key that signs a decision at one broker. The broker enforces which key it accepts;
/// this keeps the phone from locking itself out while a broker moves to the Face ID key.
public enum DecisionKeyRoute {
    /// `confirm` records that this broker holds the decision key. After that the old key is never used again.
    @MainActor
    public static func perform<T>(
        isConfirmed: () throws -> Bool, confirm: () throws -> Void,
        enrol: @MainActor () async throws -> Void,
        withDecisionKey: @MainActor () async throws -> T,
        withSigningKey: @MainActor () async throws -> T
    ) async throws -> T {
        if try isConfirmed() {
            do {
                return try await withDecisionKey()
            } catch BrokerError.http(401) {
                // A broker that was rolled back and upgraded again needs the same key enrolled again.
                do { try await enrol() } catch { throw BrokerError.http(401) }
                return try await withDecisionKey()
            }
        }
        do {
            try await enrol()
        } catch BrokerError.http(409) {
            // A conflict alone cannot prove that the broker holds this particular key.
            return try await proveAcceptance(withDecisionKey, confirm: confirm)
        } catch let error as BrokerError where lacksEnrolment(error) {
            do {
                return try await withSigningKey()
            } catch BrokerError.http(401) {
                // This broker took the decision key at pairing and has no enrol route.
                return try await proveAcceptance(withDecisionKey, confirm: confirm)
            }
        }
        try confirm()
        return try await withDecisionKey()
    }

    @MainActor
    private static func proveAcceptance<T>(
        _ operation: @MainActor () async throws -> T, confirm: () throws -> Void
    ) async throws -> T {
        let result = try await operation()
        // An unavailable private request can return false before checking the signature.
        // A claimed delivery cannot be requested twice. Retry the marker on a later decision.
        if (result as? Bool) != false { try? confirm() }
        return result
    }

    /// Older brokers reject the new challenge path with 400 or 404; a sign-in gate hides a route not yet opened.
    private static func lacksEnrolment(_ error: BrokerError) -> Bool {
        switch error {
        case .http(400), .http(404), .routeProtected: return true
        default: return false
        }
    }
}

struct UnsentCancellation: Error {}

extension DecisionKeyRoute {
    @MainActor
    static func attempt<T>(onRejected: () -> Void, send: @MainActor () async throws -> T) async throws -> T {
        do {
            return try await send()
        } catch {
            // Re-arm only when the broker could not have consumed the claim.
            switch error {
            case is UnsentCancellation:
                onRejected()
                throw CancellationError()
            case BrokerError.http(401), BrokerError.routeProtected:
                onRejected()
            default: break
            }
            throw error
        }
    }
}
