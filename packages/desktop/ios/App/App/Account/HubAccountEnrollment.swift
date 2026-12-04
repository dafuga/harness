import Foundation

enum HubEnrollmentPlatform: String { case iphone, mac }

extension HubAccountSession {
    func loadLoginDevice(_ credential: HubAccountCredential) throws -> SealedDevice {
        let store = try HubLoginDeviceStore(credential, base: loginKeys)
        if let kept = try SealedDeviceStore.load(from: store) { return kept }
        let device = try makeLoginDevice()
        try SealedDeviceStore.save(device, to: store)
        return device
    }

    func bootstrapDevice(_ device: SealedDevice, credential: HubAccountCredential, origin: URL,
                         _ done: @escaping Status) {
        guard #available(iOS 17.0, macOS 14.0, *) else { return done(.failure(.refused)) }
        let attempt = deviceCheck
        do {
            let pins = try HubLoginDeviceStore(credential, base: loginPins)
            guard pins.load(HubLoginAdmission.pinName) == nil else { return done(.failure(.refused)) }
            let store = try HubLoginDeviceStore(credential, base: loginKeys)
            let ledger = HubLoginLedger(session: self, credential: credential, device: device)
            try HubLoginBootstrap.prepare(ledger, store: store).publish(ledger) { result in
                guard self.deviceCheck == attempt, self.live() == credential else { return done(.failure(.superseded)) }
                switch result {
                case .success: self.checkDevice(credential, origin, done, allowBootstrap: false)
                case .failure(let failure): done(.failure(failure))
                }
            }
        } catch { done(.failure(error as? HubAccountFailure ?? .unkept)) }
    }
}

/// This installation keeps its pending genesis and recovery secret together before publishing.
struct HubLoginBootstrap: Codable {
    static let record = "sealed-account-bootstrap"
    let deviceId: String
    let hash: String
    let body: Data
    let recoverySecret: Data

    static func saved(_ store: HubLoginDeviceStore) throws -> HubLoginBootstrap? {
        try store.load(record).map { try JSONDecoder().decode(Self.self, from: $0) }
    }

    @available(iOS 17.0, macOS 14.0, *)
    static func prepare(_ ledger: HubLoginLedger, store: HubLoginDeviceStore) throws -> HubLoginBootstrap {
        if let prior = try saved(store) {
            guard prior.deviceId == ledger.device.deviceId else { throw HubAccountFailure.refused }
            return prior
        }
        let fresh = try make(ledger)
        try store.save(record, JSONEncoder().encode(fresh))
        return fresh
    }

    @available(iOS 17.0, macOS 14.0, *)
    private static func make(_ ledger: HubLoginLedger) throws -> HubLoginBootstrap {
        let device = ledger.device
        let account = ledger.credential.subject
        let recovery = try SealedDevice.create(enclave: false)
        let recoverySecret = SealedRecovery.newSecret()
        let scope = SealedRawScopeKeys.make()
        let id = RemoteCoding.base64url(scope.scopeId)
        let genesis = SealedJson.object([
            "type": .string("genesis"), "account": .string(account),
            "devices": .array([SealedChainDevice(device, role: "admin", scopes: [id]).json,
                               SealedChainDevice(recovery, role: "recovery", scopes: [id]).json]),
            "scopes": .array([try SealedScopeCommitment(scope).json])
        ])
        let now = Int64(ledger.session.now().timeIntervalSince1970 * 1000)
        let entry = try device.sign(SealedChainEntry(seq: 0, prev: "", at: now, body: genesis))
        let grants = try [device, recovery].map {
            try SealedGrantCrypto.wrap(account: account, raw: scope, deviceId: $0.deviceId, recipientPublic: $0.kemPublic)
        }
        let blob = try SealedRecovery.seal(recovery, secret: recoverySecret)
        let wire = SealedJson.object(["entry": entry.json, "grants": .array(grants.map(\.enrollmentJson)),
                                      "recovery": .string(blob)])
        return HubLoginBootstrap(deviceId: device.deviceId, hash: entry.hash, body: Data(wire.canonical.utf8),
                                 recoverySecret: recoverySecret)
    }

    func publish(_ ledger: HubLoginLedger, _ done: @escaping (Result<Void, HubAccountFailure>) -> Void) throws {
        let call = HubAccountCall(method: "POST", path: "/api/sync/v1/bootstrap", body: body)
        try ledger.send(call) { result in
            do {
                let reply = try result.get()
                guard [200, 201].contains(reply.status) else { return done(.failure(.hub(reply))) }
                let receipt = try SealedJson.parse(reply.data)
                guard receipt["seq"]?.number == 0, receipt["hash"]?.text == hash
                else { return done(.failure(.refused)) }
                done(.success(()))
            } catch { done(.failure(error as? HubAccountFailure ?? .failed)) }
        }
    }
}

/// Kept before the first POST so a lost reply or process restart reopens the same mailbox.
struct LoginEnrollmentNonce: Codable {
    let value: Data
    let issued: Date

    static let name = "enrollment-opening"

    static func current(_ store: HubLoginDeviceStore, now: Date) throws -> LoginEnrollmentNonce {
        if let data = store.load(name) {
            let kept = try JSONDecoder().decode(Self.self, from: data)
            let age = now.timeIntervalSince(kept.issued)
            guard kept.value.count == 32, (0..<600).contains(age) else { throw HubAccountFailure.approvalExpired }
            return kept
        }
        let fresh = Self(value: RemoteCoding.random(32), issued: now)
        try store.save(name, JSONEncoder().encode(fresh))
        return fresh
    }
}

/// Used on the account queue. Status polls share an in-flight request. Replies must identify
/// this phone's exact opening before the login can report that another device can approve it.
final class HubAccountEnrollment {
    typealias Completion = (Result<Void, HubAccountFailure>) -> Void
    private var waiters: [Completion] = []
    private(set) var verificationCode: String?
    private(set) var mailbox: EnrollMailbox?

    func open(_ session: HubAccountSession, device: SealedDevice, _ done: @escaping Completion) {
        guard let credential = session.live(), let origin = session.origin else { return done(.failure(.signedOut)) }
        do {
            let store = try HubLoginDeviceStore(credential, base: session.loginKeys)
            let nonce = try LoginEnrollmentNonce.current(store, now: session.now())
            let request = try EnrollRequest(device: device, nonce: nonce.value)
            waiters.append(done)
            guard waiters.count == 1 else { return }
            let prior = mailbox?.id
            let path = "/api/sync/v1/enroll" + (prior.map { "/" + $0 } ?? "")
            var fields = request.opening.fields
            fields["platform"] = session.enrollmentPlatform.rawValue
            var call = HubAccountCall(method: prior == nil ? "POST" : "GET", path: path,
                                      body: prior == nil ? RemoteCoding.json(fields) : nil)
            call.device = device.deviceId
            session.send(call, origin, credential.token) { result in
                do {
                    let received = try self.accept(result.get(), opening: request.opening, prior: prior)
                    self.mailbox = received
                    let comparison = HubLoginComparison(session: session, request: request, credential: credential, mailbox: received)
                    comparison.advance(self.finish)
                } catch { self.finish(.failure(error as? HubAccountFailure ?? .failed)) }
            }
        } catch let failure as HubAccountFailure { done(.failure(failure)) }
        catch { done(.failure(.unkept)) }
    }

    private func accept(_ reply: HubAccountReply, opening: EnrollOpening, prior: String?) throws -> EnrollMailbox {
        if prior != nil, reply.status == 404 { throw HubAccountFailure.approvalExpired }
        guard reply.status == 200 || (prior == nil && reply.status == 201) else { throw HubAccountFailure.hub(reply) }
        let json = try SealedJson.parse(reply.data)
        let received = try EnrollMailbox(json)
        guard prior == nil || received.id == prior, try received.opening() == opening else { throw HubAccountFailure.failed }
        if case .bool(true) = json["denied"] { throw HubAccountFailure.approvalDenied }
        return received
    }

    private func finish(_ result: Result<String?, HubAccountFailure>) {
        verificationCode = try? result.get()
        let callbacks = waiters
        waiters.removeAll()
        callbacks.forEach { $0(result.map { _ in () }) }
    }

    func forget(_ store: HubLoginDeviceStore) {
        store.remove(LoginEnrollmentNonce.name)
        HubLoginComparison.forget(store)
    }
}
