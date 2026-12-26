import CryptoKit
import Foundation

private final class MemoryViewerVault: PrivateBrowserViewerVault {
    var records: [String: RemoteRecord] = [:]
    var shown: Set<String> = []
    private func k(_ a: String, _ h: String) -> String { "\(a)|\(h)" }
    func load(account: String, hostId: String) -> RemoteRecord? { records[k(account, hostId)] }
    func save(_ record: RemoteRecord, account: String, hostId: String) throws { records[k(account, hostId)] = record }
    func wipe(account: String, hostId: String) { records.removeValue(forKey: k(account, hostId)) }
    func knowsShownCode(account: String, hostId: String) -> Bool { shown.contains(k(account, hostId)) }
    func markShownCode(account: String, hostId: String) { shown.insert(k(account, hostId)) }
}

private final class FakeViewerLink: RemoteLink {
    weak var delegate: RemoteLinkDelegate?
    var sent: [[String: Any]] = []
    var closed = false
    let onSend: ([String: Any], FakeViewerLink) -> Void

    init(onSend: @escaping ([String: Any], FakeViewerLink) -> Void) { self.onSend = onSend }
    func open() { delegate?.linkReady(self, generation: 1) }
    func close() { closed = true }
    func send(_ message: Data) -> Bool {
        guard !closed, let obj = RemoteCoding.object(message) else { return false }
        sent.append(obj)
        onSend(obj, self)
        return true
    }
    func reply(id: String, value: Any) {
        let data = RemoteCoding.json(["type": "response", "id": id, "ok": true, "value": value])!
        delegate?.link(self, received: data)
    }
}

private func makeRecord(hostKey: String, hostId: String, account: String) -> RemoteRecord {
    let dev = P256.KeyAgreement.PrivateKey()
    return RemoteRecord(
        origin: "https://relay.example.invalid", hostId: hostId, hostKey: hostKey, hostName: "Box",
        deviceId: String(repeating: "d", count: 40), deviceName: "iPhone",
        deviceSecret: RemoteCoding.base64url(dev.rawRepresentation),
        credential: RemoteCoding.base64url(Data(repeating: 7, count: 32)),
        generation: 1, grant: RemoteGrant(["projects": [], "agents": false])!, lastOnlineAt: nil, epoch: nil, sequence: 0, methods: nil,
        accountSubject: account
    )
}

private func waitOpen(_ session: PrivateBrowserNativeSession, hostId: String) -> Result<String, RemoteFailure> {
    let sem = DispatchSemaphore(value: 0)
    var out: Result<String, RemoteFailure> = .failure(.failed("timeout"))
    session.open(hostId: hostId) { out = $0; sem.signal() }
    _ = sem.wait(timeout: .now() + 3)
    return out
}

func privateBrowserViewerChecks() {
    let hostKey = RemoteCoding.base64url(P256.KeyAgreement.PrivateKey().publicKey.x963Representation)
    let hostId = PrivateBrowserViewerCode.hostIdentity(hostKey: hostKey)!
    viewerHostMismatchCheck(hostKey: hostKey)
    viewerUnconfirmedCheck(hostKey: hostKey, hostId: hostId)
    viewerAdmissionCheck(hostKey: hostKey, hostId: hostId)
}

private func viewerHostMismatchCheck(hostKey: String) {
    let wrongHostId = String(repeating: "a", count: 40)
    var openedSocket = false
    let mismatch = PrivateBrowserNativeSession(config: .init(
        accountSubject: { "acct-synth-1" },
        pairHost: { _, _, done in done(.success(makeRecord(hostKey: hostKey, hostId: wrongHostId, account: "acct-synth-1"))) },
        makeLink: { _, _ in openedSocket = true; return FakeViewerLink { _, _ in } },
        vault: MemoryViewerVault()
    ))
    if case .failure = waitOpen(mismatch, hostId: wrongHostId) {
        check(!openedSocket, "viewer refuses mismatched hostKey before opening socket")
    } else { check(false, "viewer must fail on mismatched hostKey") }
}

private func viewerUnconfirmedCheck(hostKey: String, hostId: String) {
    let unconfirmed = PrivateBrowserNativeSession(config: .init(
        accountSubject: { "acct-synth-1" },
        pairHost: { _, _, done in done(.success(makeRecord(hostKey: hostKey, hostId: hostId, account: "acct-synth-1"))) },
        makeLink: { _, _ in
            FakeViewerLink { req, link in
                if req["method"] as? String == "session.attach", let id = req["id"] as? String {
                    link.reply(id: id, value: ["methods": ["browserStatus"]])
                }
            }
        },
        vault: MemoryViewerVault()
    ))
    if case .failure(let err) = waitOpen(unconfirmed, hostId: hostId) {
        check(err.message.contains("pairing code"), "viewer refuses host that skips browserPair")
    } else { check(false, "viewer must fail when host skips browserPair") }
}

private func viewerAdmissionCheck(hostKey: String, hostId: String) {
    let account = "acct-synth-1"
    let vault = MemoryViewerVault()
    var round = 0
    var seenCode: String?
    var lostId: String?
    let hostNumber = RemoteCoding.base64url(Data(repeating: 9, count: 32))
    let live = PrivateBrowserNativeSession(config: .init(
        accountSubject: { account },
        pairHost: { _, _, done in done(.success(makeRecord(hostKey: hostKey, hostId: hostId, account: account))) },
        makeLink: { _, q in
            round += 1
            let currentRound = round
            return FakeViewerLink { req, link in
                guard let id = req["id"] as? String, let m = req["method"] as? String else { return }
                if m == "session.attach" {
                    link.reply(id: id, value: ["methods": currentRound == 1 ? ["browserPair"] : ["browserStatus"]])
                } else if m == "browserPair" {
                    let input = req["input"] as? [String: Any] ?? [:]
                    if input["commitment"] != nil { link.reply(id: id, value: ["number": hostNumber]) }
                    else {
                        link.reply(id: id, value: [:])
                        q.asyncAfter(deadline: .now() + 0.05) { link.delegate?.link(link, closed: .lost) }
                    }
                } else if m == "browserStatus" {
                    link.reply(id: id, value: ["state": "watching"])
                }
            }
        },
        vault: vault
    ))
    live.onCode = { _, code in if let code { seenCode = code } }
    live.onLost = { lostId = $0 }
    guard case .success(let sid) = waitOpen(live, hostId: hostId) else {
        return check(false, "viewer should admit after browserPair code confirmation")
    }
    check(seenCode?.count == 6, "viewer emitted 6-digit admission code")
    check(vault.knowsShownCode(account: account, hostId: hostId), "viewer persisted shown-code marker")
    viewerAllowlistAndTeardownCheck(live: live, hostId: hostId, sid: sid, lostId: { lostId })
}

private func viewerAllowlistAndTeardownCheck(
    live: PrivateBrowserNativeSession, hostId: String, sid: String, lostId: () -> String?
) {
    let sem = DispatchSemaphore(value: 0)
    var refusedProject = false
    live.request(sessionId: sid, method: "projects.list", input: [:]) {
        if case .failure = $0 { refusedProject = true }
        sem.signal()
    }
    _ = sem.wait(timeout: .now() + 2)
    check(refusedProject, "viewer method allowlist refuses non-browser RPC")
    var statusOk = false
    live.request(sessionId: sid, method: "browserStatus", input: [:]) {
        if case .success = $0 { statusOk = true }
        sem.signal()
    }
    _ = sem.wait(timeout: .now() + 2)
    check(statusOk, "viewer forwards allowed browserStatus RPC")
    live.background()
    live.queue.sync {}
    check(lostId() == sid, "background tears down active viewer and notifies onLost")

    // Re-open (code already shown in vault) and verify endAccount also notifies onLost.
    guard case .success(let sid2) = waitOpen(live, hostId: hostId) else {
        return check(false, "viewer should reopen cleanly after background teardown")
    }
    live.endAccount()
    live.queue.sync {}
    check(lostId() == sid2, "endAccount tears down active viewer and notifies onLost")
}
