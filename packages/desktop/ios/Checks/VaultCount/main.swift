import CryptoKit
import Foundation

#if DEBUG
let flavor = "Debug"
#else
let flavor = "Release"
#endif

var passes = 0
var failures = 0

func check(_ condition: @autoclosure () -> Bool, _ label: String) {
    if condition() {
        passes += 1
    } else {
        failures += 1
        print("FAIL [\(flavor)]: \(label)")
    }
}

let brokerA = "https://broker-a.example.invalid"
let brokerB = "https://broker-b.example.invalid"
let deviceID = "harness-iphone"
let nowMs: Int64 = 1_766_000_000_000

struct StubResponse: Sendable {
    var pending: Result<BrokerClient.Pending, Error> = .success(.init(serverTime: nowMs, requests: []))
    var imports: Result<BrokerClient.PendingImports, Error> = .success(.init(serverTime: nowMs, imports: []))
    var offer: Result<PrivateBrowserOffer?, Error> = .success(nil)
}

struct StubSource: VaultPendingSource {
    let byOrigin: [String: StubResponse]

    func pending(for target: VaultPendingTarget) async throws -> BrokerClient.Pending {
        try (byOrigin[target.origin] ?? StubResponse()).pending.get()
    }

    func pendingImports(for target: VaultPendingTarget) async throws -> BrokerClient.PendingImports {
        try (byOrigin[target.origin] ?? StubResponse()).imports.get()
    }

    func privateBrowserOffer(for target: VaultPendingTarget) async throws -> PrivateBrowserOffer? {
        try (byOrigin[target.origin] ?? StubResponse()).offer.get()
    }
}

func makeRelease(id: String, expiresAt: Int64, badFingerprint: Bool = false) -> BrokerRequest {
    let key = Curve25519.KeyAgreement.PrivateKey().publicKey.rawRepresentation
    let fp = badFingerprint ? String(repeating: "0", count: 64) : BrokerProtocol.fingerprint(key)
    let json = """
    {"requestId":"\(id)","itemId":"i1","session":"s","service":"svc","action":"login",
     "reason":"r","expiresAt":\(expiresAt),"sessionPublicKey":"\(BrokerProtocol.base64url(key))",
     "sessionKeyFingerprint":"\(fp)","command":{"executable":"/bin/true","args":[],"cwd":"/"}}
    """
    return try! JSONDecoder().decode(BrokerRequest.self, from: Data(json.utf8))
}

func makeAdd(id: String, device: String = deviceID, expiresAt: Int64) -> VaultAddSummary {
    let digest = String(repeating: "a", count: 64)
    let sealed = PasswordImportDelivery.Sealed(
        senderPublicKey: BrokerProtocol.base64url(Data(repeating: 1, count: 65)),
        salt: BrokerProtocol.base64url(Data(repeating: 2, count: 32)),
        ciphertext: BrokerProtocol.base64url(Data(repeating: 3, count: 24))
    )
    return VaultAddSummary(
        addId: id, recipientDeviceId: device, importKeyFingerprint: digest,
        service: "github", domain: "github.com", expiresAt: expiresAt,
        preview: sealed, previewSha256: digest, payloadSha256: digest
    )
}

func makeImport(id: String, expiresAt: Int64, corrupt: Bool = false) -> PasswordImportSummary {
    let manifest = corrupt
        ? "not-base64!!!"
        : BrokerProtocol.base64url(Data(#"{"source":"grok-box","count":1,"services":[{"service":"github","domain":"github.com"}]}"#.utf8))
    let digest = String(repeating: "b", count: 64)
    return PasswordImportSummary(
        type: "password-import", importId: id, recipientDeviceId: deviceID,
        importKeyFingerprint: digest, manifest: manifest, ciphertextSha256: digest, expiresAt: expiresAt
    )
}

func makeOffer(id: String, expiresAt: Int64) -> PrivateBrowserOffer {
    let key = Curve25519.KeyAgreement.PrivateKey().publicKey.rawRepresentation
    let json = """
    {"requestId":"\(id)","executor":"exec","origin":"https://site.example.invalid","tabId":"tab1",
     "field":"code","action":"verify","recipeDigest":"\(String(repeating: "c", count: 64))",
     "runnerPublicKey":"\(BrokerProtocol.base64url(key))","runnerFingerprint":"\(BrokerProtocol.fingerprint(key))",
     "expiresAt":\(expiresAt)}
    """
    return try! JSONDecoder().decode(PrivateBrowserOffer.self, from: Data(json.utf8))
}

func receipt(origin: String, id: String, isAdd: Bool) -> StoredImportReceipt {
    if isAdd {
        return StoredImportReceipt(origin: origin, add: makeAdd(id: id, expiresAt: nowMs + 60_000), expiresAt: .now)
    }
    let reviewed = try! makeImport(id: id, expiresAt: nowMs + 60_000).review(for: deviceID)
    return StoredImportReceipt(origin: origin, request: reviewed, expiresAt: .now)
}

func checkSchemaAndTargets() {
    let allowed: Set<String> = ["count", "paired", "verified", "stale"]
    let unpaired = VaultPendingCountResult.unpaired.dictionary()
    check(Set(unpaired.keys) == ["paired", "verified", "stale"], "unpaired omits count and extra keys")
    check(unpaired["paired"] as? Bool == false && unpaired["stale"] as? Bool == false, "unpaired flags exact")
    let inc = VaultPendingCountResult.incomplete(paired: true).dictionary()
    check(inc["count"] == nil && inc["verified"] as? Bool == false && inc["stale"] as? Bool == true, "incomplete omits count")
    let neg = VaultPendingCountResult.verified(-1).dictionary()
    check(neg["count"] == nil && neg["verified"] as? Bool == false, "negative count rejected")
    let ok = VaultPendingCountResult.verified(3).dictionary()
    check(Set(ok.keys) == allowed && ok["count"] as? Int == 3, "verified emits only four keys")
    let dup = [
        VaultPairedEntry(machineID: "m1", origin: brokerA, deviceID: deviceID, isApprover: true),
        VaultPairedEntry(machineID: "m1", origin: brokerB, deviceID: deviceID, isApprover: true),
        VaultPairedEntry(machineID: "m2", origin: brokerB, deviceID: deviceID, isApprover: true),
        VaultPairedEntry(machineID: "m3", origin: "https://BROKER-B.EXAMPLE.INVALID:443", deviceID: deviceID, isApprover: true),
        VaultPairedEntry(machineID: "m4", origin: "https://recovery.example.invalid", deviceID: deviceID, isApprover: false)
    ]
    let targets = try? VaultPendingCountProjection.approverTargets(from: dup, browserOrigins: [brokerB])
    check(targets?.count == 2 && targets?[1].isBrowserBroker == true, "dedups machines/endpoints without poisoning second endpoint")
    let bad = try? VaultPendingCountProjection.approverTargets(
        from: [VaultPairedEntry(machineID: "bad", origin: "http://insecure.example", deviceID: deviceID, isApprover: true)],
        browserOrigins: []
    )
    check(bad == nil, "invalid paired origin fails target resolution")
}

func checkEmptyAndQueues() async {
    let tA = VaultPendingTarget(origin: brokerA, deviceID: deviceID)
    let tB = VaultPendingTarget(origin: brokerB, deviceID: deviceID, isBrowserBroker: true)
    let noTargets = await VaultPendingCountProjection.aggregate(targets: [], receipts: [], source: StubSource(byOrigin: [:]))
    check(noTargets == .unpaired, "no targets is unpaired")
    let empty = await VaultPendingCountProjection.aggregate(targets: [tA, tB], receipts: [], source: StubSource(byOrigin: [:]))
    check(empty == .verified(0), "paired fresh empty queues confirm zero")
    let id1 = "11111111111111111111111111111111"
    let id2 = "22222222222222222222222222222222"
    let id3 = "33333333333333333333333333333333"
    let id4 = "44444444444444444444444444444444"
    let uuid = "a52ed642-f0bf-4706-96f4-0ef87679ebdd"
    let stub = StubSource(byOrigin: [
        brokerA: StubResponse(
            pending: .success(.init(serverTime: nowMs, requests: [
                makeRelease(id: id1, expiresAt: nowMs + 30_000),
                makeRelease(id: id1, expiresAt: nowMs + 30_000),
                makeRelease(id: id2, expiresAt: nowMs - 1),
                makeRelease(id: id3, expiresAt: nowMs + 30_000, badFingerprint: true)
            ], adds: [
                makeAdd(id: id1, expiresAt: nowMs + 30_000),
                makeAdd(id: id2, expiresAt: nowMs + 30_000),
                makeAdd(id: id4, device: "other-device", expiresAt: nowMs + 30_000),
                makeAdd(id: id3, expiresAt: nowMs + VaultAddSummary.maximumLifetime + 1)
            ])),
            imports: .success(.init(serverTime: nowMs, imports: [
                makeImport(id: id3, expiresAt: nowMs + 30_000),
                makeImport(id: id4, expiresAt: nowMs + 30_000),
                makeImport(id: id2, expiresAt: nowMs - 1)
            ])),
            offer: .failure(BrokerError.http(404))
        ),
        brokerB: StubResponse(
            pending: .success(.init(serverTime: nowMs, requests: [
                makeRelease(id: id1, expiresAt: nowMs + 30_000)
            ])),
            imports: .failure(BrokerError.http(404)),
            offer: .success(makeOffer(id: uuid, expiresAt: nowMs + 30_000))
        )
    ])
    let saved = [receipt(origin: brokerA, id: id2, isAdd: true), receipt(origin: brokerA, id: id4, isAdd: false), receipt(origin: brokerB, id: id3, isAdd: false)]
    let count = await VaultPendingCountProjection.aggregate(targets: [tA, tB], receipts: saved, source: stub, nowMs: { nowMs })
    check(count == .verified(4), "counts 4 unique valid live items across all queues and brokers")
}

func checkPartialAndExpiry() async {
    let tA = VaultPendingTarget(origin: brokerA, deviceID: deviceID)
    let tB = VaultPendingTarget(origin: brokerB, deviceID: deviceID, isBrowserBroker: true)
    let partials: [(String, [VaultPendingTarget], StubSource)] = [
        ("pending throws", [tA], StubSource(byOrigin: [brokerA: StubResponse(pending: .failure(BrokerError.transport))])),
        ("imports 500", [tA], StubSource(byOrigin: [brokerA: StubResponse(imports: .failure(BrokerError.http(500)))])),
        ("browser broker 404", [tB], StubSource(byOrigin: [brokerB: StubResponse(offer: .failure(BrokerError.http(404)))])),
        ("offer invalid", [tA], StubSource(byOrigin: [brokerA: StubResponse(offer: .failure(BrokerError.invalidRequest))])),
        ("zero serverTime", [tA], StubSource(byOrigin: [brokerA: StubResponse(pending: .success(.init(serverTime: 0, requests: [])))])),
        ("corrupt import", [tA], StubSource(byOrigin: [brokerA: StubResponse(imports: .success(.init(serverTime: nowMs, imports: [makeImport(id: "55555555555555555555555555555555", expiresAt: nowMs + 30_000, corrupt: true)])))])),
        ("second broker fails", [tA, tB], StubSource(byOrigin: [brokerA: StubResponse(), brokerB: StubResponse(pending: .failure(BrokerError.http(503)))]))
    ]
    for (label, targets, source) in partials {
        let result = await VaultPendingCountProjection.aggregate(targets: targets, receipts: [], source: source, nowMs: { nowMs })
        check(result == .incomplete(paired: true), "partial fails closed: \(label)")
    }
    let expiredOffer = StubSource(byOrigin: [brokerB: StubResponse(imports: .failure(BrokerError.http(404)), offer: .failure(BrokerError.expired))])
    let expiredResult = await VaultPendingCountProjection.aggregate(targets: [tB], receipts: [], source: expiredOffer, nowMs: { nowMs })
    check(expiredResult == .verified(0), "expired offer counts as zero")
    let staleOffer = StubSource(byOrigin: [brokerB: StubResponse(imports: .failure(BrokerError.http(404)), offer: .success(makeOffer(id: "a52ed642-f0bf-4706-96f4-0ef87679ebdd", expiresAt: nowMs + 120_000)))])
    let staleResult = await VaultPendingCountProjection.aggregate(targets: [tB], receipts: [], source: staleOffer, nowMs: { nowMs })
    check(staleResult == .incomplete(paired: true), "offer beyond max lifetime rejected")
}

checkSchemaAndTargets()
await checkEmptyAndQueues()
await checkPartialAndExpiry()
print("Vault count checks (\(flavor)): \(passes) passed, \(failures) failed.")
exit(failures == 0 ? 0 : 1)
