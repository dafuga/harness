import Foundation

extension BrokerClient {
    private struct PushSubscription: Encodable {
        let token: String?

        private enum CodingKeys: String, CodingKey { case kind, token }

        func encode(to encoder: Encoder) throws {
            var fields = encoder.container(keyedBy: CodingKeys.self)
            try fields.encode("apns-subscription-v1", forKey: .kind)
            try fields.encode(token, forKey: .token)
        }
    }

    public struct HistoryEntry: Decodable, Identifiable, Equatable, Sendable {
        public let id: String
        public let item: String
        public let site: String
        public let action: String
        public let method: String
        public let host: String
        public let outcome: String
        public let time: String
    }

    private struct HistoryEnvelope: Decodable {
        let history: [HistoryEntry]
    }

    public func history(sign: Sign) async throws -> [HistoryEntry] {
        let envelope: HistoryEnvelope = try await authenticated(.history, payload: Data(), sign: sign)
        return envelope.history
    }

    public func pending(publishing key: VaultAddKeyPublication? = nil, sign: Sign) async throws -> Pending {
        guard let key else { return try await authenticated(.requests, payload: Data(), sign: sign) }
        do {
            return try await authenticated(.requests, payload: JSONEncoder().encode(key), sign: sign)
        } catch BrokerError.http(400) {
            return try await authenticated(.requests, payload: Data(), sign: sign)
        }
    }

    public func updatePushSubscription(deviceToken: Data?, sign: Sign) async throws {
        if let deviceToken, !(1...256).contains(deviceToken.count) {
            throw BrokerError.invalidDevice
        }
        let token = deviceToken.map { $0.map { String(format: "%02x", $0) }.joined() }
        let payload = try JSONEncoder().encode(PushSubscription(token: token))
        try await acknowledge(.requests, payload: payload, sign: sign)
    }

    public func decide(_ decision: Decision, challengeSign: Sign? = nil, sign: Sign) async throws {
        let response: Acknowledgment = try await authenticated(
            .decision, payload: JSONEncoder().encode(decision), challengeSign: challengeSign, sign: sign
        )
        guard response.ok else { throw BrokerError.malformedResponse }
    }

    public func decideVaultAdd(
        _ decision: VaultAddDecision, challengeSign: Sign? = nil, sign: Sign
    ) async throws -> VaultAddDelivery? {
        let payload = try JSONEncoder().encode(decision)
        if decision.decision == .approve {
            return try await authenticated(.decision, payload: payload, challengeSign: challengeSign, sign: sign)
        }
        try await acknowledge(.decision, payload: payload, challengeSign: challengeSign, sign: sign)
        return nil
    }

    public func pendingImports(sign: Sign) async throws -> PendingImports {
        try await authenticated(.imports, payload: Data(), sign: sign)
    }

    public func decideImport(
        _ decision: PasswordImportDecision, challengeSign: Sign? = nil, sign: Sign
    ) async throws -> PasswordImportDelivery? {
        let payload = try JSONEncoder().encode(decision)
        if decision.decision == .approve {
            return try await authenticated(.importDecision, payload: payload, challengeSign: challengeSign, sign: sign)
        }
        try await acknowledge(.importDecision, payload: payload, challengeSign: challengeSign, sign: sign)
        return nil
    }

    public func privateBrowserOffer(sign: Sign) async throws -> PrivateBrowserOffer? {
        let reply: PrivateOfferReply = try await authenticated(
            .privateBrowserOffer, payload: Data("{}".utf8), sign: sign
        )
        let offer = try reply.verified(
            origin: origin, deviceID: deviceID,
            executorKey: PrivateBrowserExecutorPins.keys[origin]
        )
        _ = try offer?.recipient(now: Int64(Date().timeIntervalSince1970 * 1_000))
        return offer
    }

    public func approveBrowserViewer(code: String, challengeSign: Sign? = nil, sign: Sign) async throws -> Bool {
        guard BrokerProtocol.validViewerCode(code) else { throw BrokerError.invalidRequest }
        let payload = try JSONEncoder().encode(["code": code])
        let reply: ViewerGrantReply = try await authenticated(
            .privateBrowserViewerGrant, payload: payload, challengeSign: challengeSign, sign: sign
        )
        return reply.status == .approved
    }

    /// The native caller confirms locally before providing the field. Only its sealed bytes are sent.
    public func submitPrivateBrowserFields(
        _ values: [String], for offer: PrivateBrowserOffer, challengeSign: Sign? = nil, sign: Sign
    ) async throws -> Bool {
        let payload = try offer.seal(values, now: Int64(Date().timeIntervalSince1970 * 1_000))
        return try await submitSealedFields(payload, challengeSign: challengeSign, sign: sign)
    }

    func submitSealedFields(_ payload: Data, challengeSign: Sign?, sign: Sign) async throws -> Bool {
        let reply: PrivateSubmitReply = try await authenticated(.privateBrowserSubmit, payload: payload, challengeSign: challengeSign, sign: sign)
        return reply.status == .completed
    }

    /// True once the broker has ended this request. Nothing sealed is sent.
    func refusePrivateBrowser(_ offer: PrivateBrowserOffer, challengeSign: Sign?, sign: Sign) async throws -> Bool {
        let reply: PrivateSubmitReply = try await authenticated(
            .privateBrowserSubmit, payload: offer.refusal(), challengeSign: challengeSign, sign: sign
        )
        return reply.status == .refused
    }

    public func completeImport(_ completion: PasswordImportCompletion, sign: Sign) async throws {
        try await acknowledge(.importComplete, payload: JSONEncoder().encode(completion), sign: sign)
    }
}

/// The review limits authorization, not the arrival of a response already authorized.
@available(iOS 17.0, *)
struct VaultReviewWindow {
    let opened: ContinuousClock.Instant
    init(opened: ContinuousClock.Instant = .now) { self.opened = opened }

    func current(at now: ContinuousClock.Instant = .now) -> Bool {
        now < opened.advanced(by: .seconds(45))
    }
}

/// Each broker has separate one-shot queues for adds and imports.
@MainActor
final class VaultClaimAttempts {
    struct Claim {
        let id: String
        let expiresAt: Int64
    }

    private var attempted: [String: Int64] = [:]

    func prune(at now: Int64) { attempted = attempted.filter { $0.value > now } }
    func contains(_ id: String) -> Bool { attempted[id] != nil }

    func claim<T>(_ id: String, send: @MainActor () async throws -> T) async throws -> T {
        guard !contains(id) else { throw BrokerError.expired }
        return try await DecisionKeyRoute.attempt(onRejected: { attempted.removeValue(forKey: id) }, send: send)
    }

    func signature(
        _ input: Data, for claim: Claim, sign: BrokerClient.Sign, validate: () throws -> Void
    ) throws -> Data {
        try Task.checkCancellation()
        guard !contains(claim.id) else { throw BrokerError.expired }
        try validate()
        let signature = try sign(input)
        try Task.checkCancellation()
        try validate()
        attempted[claim.id] = claim.expiresAt
        return signature
    }
}
