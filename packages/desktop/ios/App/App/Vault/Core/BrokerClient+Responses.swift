import CryptoKit
import Foundation

extension BrokerClient {
    public struct Pending: Codable, Sendable {
        public let serverTime: Int64
        public let requests: [BrokerRequest]
        public var adds: [VaultAddSummary]? = nil
    }

    public struct PendingImports: Codable, Sendable {
        public let serverTime: Int64
        public let imports: [PasswordImportSummary]
    }

    struct Acknowledgment: Decodable { let ok: Bool }
    struct PrivateSubmitReply: Decodable {
        enum Status: String, Decodable { case completed, refused, unavailable }
        let status: Status
    }
    struct ViewerGrantReply: Decodable {
        enum Status: String, Decodable { case approved, unavailable }
        let status: Status
    }
}

/// The reviewed scope shown in the native form. The recipient key must match its fingerprint.
public struct PrivateBrowserOffer: Decodable, Equatable, Sendable {
    public let executor: String
    public let origin: String
    public var path: String? = nil
    public let field: String
    public let fields: [String]?
    public let action: String
    public let requestId: String
    public let expiresAt: Int64
    let tabId: String
    let recipeDigest: String
    let runnerPublicKey: String
    let runnerFingerprint: String

    var profileRequest: Bool { action == "unlock-profile" || field == "profile-key" }
    /// Version 2 lets Harness reopen the page once more in the session. The screen has to say so.
    var mayReopen: Bool { recipeDigest == Self.profileRecipe(2) }

    private static let profile = "harness-browser-google-slack"
    private static func profileRecipe(_ version: Int) -> String {
        BrokerProtocol.fingerprint(Data("unlock-profile/v\(version)/\(profile)".utf8))
    }

    /// Fixed allowlist of (paired broker origin -> pinned executor) permitted for saved-card fill.
    /// Changing this list requires Chief of Staff review. An empty list means no fill.
    enum SavedCardAllowlist {
        static let brokersToExecutors: [String: String] = [:]
    }

    /// Canonical origin + path (never query or fragment) shown on the iPhone approval screen.
    var shopAddress: String {
        guard let cleanPath = Self.cleanPath(path) else { return origin }
        return origin + cleanPath
    }

    static func cleanPath(_ raw: String?) -> String? {
        let value = raw ?? "/"
        guard value.hasPrefix("/"), !value.contains("?"), !value.contains("#"),
              value.utf8.count <= 256 else { return nil }
        return value
    }

    /// Phone-side check for saved-card fill: accepts only a paired broker & executor on the fixed
    /// allowlist, computes the recipe digest itself from origin+path and fields, 60s max lifetime.
    /// Merchant and amount ("The page says") are display-only and never used to decide.
    func permitsPinnedSavedCard(
        broker: String,
        now: Int64,
        allowlist: [String: String] = SavedCardAllowlist.brokersToExecutors
    ) -> Bool {
        guard let expectedExecutor = allowlist[broker], !expectedExecutor.isEmpty,
              executor == expectedExecutor,
              let cleanPath = Self.cleanPath(path),
              action == "fill-card",
              field == "payment-details",
              fields == ["card-number", "expiry-month", "expiry-year", "security-code"],
              UUID(uuidString: tabId)?.uuidString.lowercased() == tabId,
              expiresAt - now <= 60_000,
              (try? BrokerProtocol.origin(origin)) != nil,
              (try? recipient(now: now)) != nil
        else { return false }
        let expectedRecipe = "v1|\(expectedExecutor)|\(origin)\(cleanPath)|fill-card|payment-details|card-number,expiry-month,expiry-year,security-code|no-submit"
        return recipeDigest == BrokerProtocol.fingerprint(Data(expectedRecipe.utf8))
    }

    func permitsPayPalCard(broker: String, now: Int64) -> Bool {
        let recipe = "v1|paypal-card-mb2|https://www.paypal.com/myaccount/money/cards/new|fill-card|payment-details|cc-number,cc-exp,cc-csc|MM/YY|no-submit"
        return broker == "https://pb-mb2.novaylo.com" && executor == "paypal-card-mb2"
            && origin == "https://www.paypal.com" && field == "payment-details" && action == "fill-card"
            && fields == ["card-number", "expiry-month", "expiry-year", "security-code"]
            && UUID(uuidString: tabId)?.uuidString.lowercased() == tabId
            && recipeDigest == BrokerProtocol.fingerprint(Data(recipe.utf8))
            && (try? recipient(now: now)) != nil && expiresAt - now <= 60_000
    }

    func checkProfile(now: Int64) throws {
        let profile = Self.profile
        guard action == "unlock-profile", field == "profile-key", fields == nil,
              origin == "https://profile.harness.invalid", tabId == profile, executor == profile,
              recipeDigest == Self.profileRecipe(1) || mayReopen, expiresAt > now, expiresAt - now <= 60_000
        else { throw BrokerError.invalidRequest }
        _ = try recipient(now: now)
    }

    func sealProfile(now: Int64, key: () throws -> Data) throws -> Data {
        try checkProfile(now: now)
        var bytes = try key()
        defer { bytes.resetBytes(in: bytes.startIndex..<bytes.endIndex) }
        guard bytes.count == 32 else { throw BrokerError.invalidCredential }
        return try seal(BrokerProtocol.base64url(bytes), now: now)
    }

    var fieldNames: [String] { fields ?? [field] }

    var website: String {
        String(origin.dropFirst("https://".count))
    }

    func recipient(now: Int64) throws -> Curve25519.KeyAgreement.PublicKey {
        guard now < expiresAt else { throw BrokerError.expired }
        _ = try BrokerProtocol.origin(origin)
        let key = try BrokerProtocol.decode(runnerPublicKey, size: 32)
        let identifier = #"\A[A-Za-z0-9][A-Za-z0-9_-]{0,127}\z"#
        guard expiresAt - now <= 90_000,
              UUID(uuidString: requestId)?.uuidString.lowercased() == requestId,
              recipeDigest.range(of: #"\A[0-9a-f]{64}\z"#, options: .regularExpression) != nil,
              fields.map({ (2...8).contains($0.count) && Set($0).count == $0.count }) ?? true,
              ([executor, action, field, tabId] + (fields ?? [])).allSatisfy({
                  $0.range(of: identifier, options: .regularExpression) != nil
              }),
              BrokerProtocol.fingerprint(key) == runnerFingerprint else { throw BrokerError.invalidRequest }
        return try Curve25519.KeyAgreement.PublicKey(rawRepresentation: key)
    }
}

extension PrivateBrowserOffer {
    /// The caller pins the reviewed destination and recipe before requesting biometric access.
    func sealCard(
        _ record: Data, now: Int64, agreement: (P256.KeyAgreement.PublicKey) throws -> SharedSecret
    ) throws -> Data {
        guard action == "fill-card", fields == ["card-number", "expiry-month", "expiry-year", "security-code"]
        else { throw BrokerError.invalidRequest }
        _ = try recipient(now: now)
        let card = try VaultCard.open(record, agreement: agreement)
        guard card.validForEntry else { throw BrokerError.invalidCredential }
        return try seal([card.number, card.month, card.year, card.verificationCode], now: now)
    }

    func seal(_ value: String, now: Int64) throws -> Data {
        try seal([value], now: now)
    }

    func seal(_ values: [String], now: Int64) throws -> Data {
        guard values.count == fieldNames.count, values.allSatisfy({ !$0.isEmpty })
        else { throw BrokerError.invalidCredential }
        var plaintext = if fields != nil {
            try JSONEncoder().encode(values)
        } else {
            Data(values[0].utf8)
        }
        defer { plaintext.resetBytes(in: plaintext.startIndex..<plaintext.endIndex) }
        let key = try recipient(now: now)
        let sealed = try SecretEnvelope.seal(
            plaintext, to: key, requestID: requestId,
            using: .init(sender: .init(), salt: BrokerProtocol.random32Bytes())
        )
        return try JSONEncoder().encode(Submission(offer: self, sealed: sealed))
    }

    private struct Submission: Encodable {
        let offer: PrivateBrowserOffer
        let sealed: SecretEnvelope

        enum CodingKeys: String, CodingKey {
            case executor, origin, path, field, fields, action, requestId, expiresAt, tabId, recipeDigest, runnerFingerprint, sealed
        }

        func encode(to encoder: Encoder) throws {
            var fields = encoder.container(keyedBy: CodingKeys.self)
            try fields.encode(offer.executor, forKey: .executor)
            try fields.encode(offer.origin, forKey: .origin)
            try fields.encodeIfPresent(offer.path, forKey: .path)
            try fields.encode(offer.field, forKey: .field)
            try fields.encodeIfPresent(offer.fields, forKey: .fields)
            try fields.encode(offer.action, forKey: .action)
            try fields.encode(offer.requestId, forKey: .requestId)
            try fields.encode(offer.expiresAt, forKey: .expiresAt)
            try fields.encode(offer.tabId, forKey: .tabId)
            try fields.encode(offer.recipeDigest, forKey: .recipeDigest)
            try fields.encode(offer.runnerFingerprint, forKey: .runnerFingerprint)
            try fields.encode(sealed, forKey: .sealed)
        }
    }
}

/// The broker's time as last heard, and how long a queued item may still be answered.
@available(iOS 17.0, *)
struct BrokerClock {
    private let serverTime: Int64
    private let receivedAt = ContinuousClock.now

    init() { serverTime = 0 }

    init(serverTime: Int64) throws {
        guard (0...4_102_444_800_000).contains(serverTime) else { throw BrokerError.malformedResponse }
        self.serverTime = serverTime
    }

    var isSynchronized: Bool { serverTime > 0 }

    var now: Int64 {
        let elapsed = receivedAt.duration(to: .now).components
        return serverTime + elapsed.seconds * 1_000 + elapsed.attoseconds / 1_000_000_000_000_000
    }

    func remaining(_ expiresAt: Int64, maximumLifetime: Int64 = 120_000) -> Int64 {
        guard expiresAt > serverTime, expiresAt - serverTime <= maximumLifetime else { return 0 }
        return max(0, expiresAt - now)
    }

    /// The longest a broker may let a sign-in wait: its `maxRequestTtlSeconds`.
    static let longestSignIn: Int64 = 600_000

    /// How long a queued sign-in may still be answered. Zero hides it.
    func remaining(_ request: BrokerRequest) -> Int64 {
        remaining(request.expiresAt, maximumLifetime: Self.longestSignIn)
    }
}
