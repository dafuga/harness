import Foundation

/// The sealed identity is available only to the current installation's Hub login.
struct HubLoginDeviceStore: SealedSecretStore {
    let base: SealedSecretStore
    let prefix: String

    init(_ credential: HubAccountCredential, base: SealedSecretStore) throws {
        guard let binding = credential.installationBinding else { throw HubAccountFailure.unkept }
        self.base = base
        let label = [credential.origin, credential.subject, binding.uuidString].joined(separator: "\0")
        prefix = "hub-login-" + RemoteCoding.hex(RemoteCoding.sha256(Data(label.utf8))) + "-"
    }

    func load(_ name: String) -> Data? { base.load(prefix + name) }
    func save(_ name: String, _ data: Data) throws { try base.save(prefix + name, data) }
    func remove(_ name: String) { base.remove(prefix + name) }
}

enum HubDeviceStage: String {
    case checking = "checking-device", first = "first-device", waiting = "waiting-for-approval", approved
}

/// The same JSON array transcript as the Hub's native enrollment exchange.
struct HubEnrollmentKeyProof {
    let device: SealedDevice
    let requestId = RemoteCoding.base64url(RemoteCoding.random(16))

    private var signingPublic: String { RemoteCoding.base64url(device.signingPublic) }
    private var kemPublic: String { RemoteCoding.base64url(device.kemPublic) }

    func challenge(_ verifier: String) -> String {
        let fields = ["harness/enrollment/handoff/v1", verifier, requestId, device.deviceId, signingPublic, kemPublic]
        return RemoteCoding.base64url(RemoteCoding.sha256(Self.transcript(fields)))
    }

    func sign(_ handoffId: String, challenge: String) throws -> [String: String] {
        let message = Self.transcript(["harness/enrollment/proof/v1", handoffId, challenge])
        return ["requestId": requestId, "deviceId": device.deviceId,
                "signingPublic": signingPublic, "kemPublic": kemPublic,
                "signature": RemoteCoding.base64url(try device.signing.sign(message))]
    }

    private static func transcript(_ fields: [String]) -> Data {
        // All variable fields use the base64url alphabet. Keep the protocol labels' slashes literal.
        Data(("[\"" + fields.joined(separator: "\",\"") + "\"]").utf8)
    }
}

extension HubAccountSession {
    private static let devicePath = "/api/sync/v1/device-session"

    func makeHandoffProof(google: Bool) throws -> HubAccountProof {
        guard google else { return HubAccountProof() }
        let device = try pendingLoginDevice ?? makeLoginDevice()
        pendingLoginDevice = device
        return HubAccountProof(enrollment: HubEnrollmentKeyProof(device: device))
    }

    func checkDevice(_ credential: HubAccountCredential, _ origin: URL, _ done: @escaping Status,
                     allowBootstrap: Bool = true) {
        deviceCheck += 1
        deviceStage = .checking
        enrolledDevice = nil
        let device: SealedDevice
        do {
            let store = try HubLoginDeviceStore(credential, base: loginKeys)
            if let kept = try SealedDeviceStore.load(from: store) { device = kept }
            else {
                device = try makeLoginDevice()
                try SealedDeviceStore.save(device, to: store)
            }
        } catch {
            deviceStage = .checking
            return done(.failure(.unkept))
        }
        let attempt = deviceCheck
        var call = HubAccountCall(method: "GET", path: Self.devicePath)
        call.device = device.deviceId
        send(call, origin, credential.token) { result in
            guard attempt == self.deviceCheck else { return done(.failure(.superseded)) }
            guard case .success(let reply) = result else {
                self.deviceStage = .checking
                return done(result.map { _ in self.snapshot })
            }
            guard reply.status == 200 else { return self.finishDevice(reply, device: device, done) }
            let body = RemoteCoding.object(reply.data)
            switch body?["state"] as? String {
            case "proof-required":
                self.proveDevice(device, challenge: body?["challenge"], credential: credential, done)
            case "waiting-for-approval":
                self.waitForApproval(device, attempt: attempt, done)
            case "first-device" where allowBootstrap && credential.subject.hasPrefix("google-"):
                self.bootstrapDevice(device, credential: credential, origin: origin, done)
            default:
                self.finishDevice(reply, device: device, done)
            }
        }
    }

    private func bootstrapDevice(_ device: SealedDevice, credential: HubAccountCredential, origin: URL,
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

    private func waitForApproval(_ device: SealedDevice, attempt: Int, _ done: @escaping Status) {
        deviceStage = .checking
        enrollment.open(self, device: device) { result in
            guard attempt == self.deviceCheck else { return done(.failure(.superseded)) }
            if case .success = result { self.deviceStage = .waiting }
            done(result.map { self.snapshot })
        }
    }

    private func proveDevice(
        _ device: SealedDevice, challenge value: Any?, credential: HubAccountCredential, _ done: @escaping Status
    ) {
        deviceStage = .checking
        guard let origin, let challenge = value as? String,
            let bytes = RemoteCoding.data(base64url: challenge), bytes.count == 32,
            RemoteCoding.base64url(bytes) == challenge else { return done(.failure(.failed)) }
        let message = Data(("harness/sealed/v1/session\0" + challenge).utf8)
        guard let signature = try? device.signing.sign(message) else { return done(.failure(.unkept)) }
        let proof = RemoteCoding.json(["challenge": challenge, "signature": RemoteCoding.base64url(signature)])
        let attempt = deviceCheck
        var call = HubAccountCall(method: "POST", path: Self.devicePath, body: proof)
        call.device = device.deviceId
        send(call, origin, credential.token) { result in
            guard attempt == self.deviceCheck else { return done(.failure(.superseded)) }
            switch result {
            case .failure(let failure): done(.failure(failure))
            case .success(let reply): self.finishDevice(reply, device: device, done)
            }
        }
    }

    private func finishDevice(_ reply: HubAccountReply, device: SealedDevice, _ done: @escaping Status) {
        if reply.status == 401 {
            erase()
            return done(.success(snapshot))
        }
        guard reply.status == 200, let name = RemoteCoding.object(reply.data)?["state"] as? String,
            let stage = HubDeviceStage(rawValue: name), stage != .checking
        else {
            deviceStage = .checking
            return done(.failure(.failed))
        }
        if stage == .approved { return verifyAdmission(device, done) }
        enrolledDevice = nil
        deviceStage = stage
        done(.success(snapshot))
    }

    func authorizedCall(_ call: HubAccountCall, _ origin: URL, _ done: @escaping Answer) {
        withApprovedDevice { result in
            switch result {
            case .failure(let failure): done(.failure(failure))
            case .success(let credential):
                self.send(call, origin, credential.token) { answer in
                    if case .success(let reply) = answer, reply.status == 401 { self.erase() }
                    done(answer)
                }
            }
        }
    }

    /// Recheck on cold entry. Pending and unknown installations have no project or computer access.
    func withApprovedDevice(_ done: @escaping (Result<HubAccountCredential, HubAccountFailure>) -> Void) {
        guard let origin, let credential = live() else { return done(.failure(.signedOut)) }
        if deviceStage == .approved { return done(.success(credential)) }
        guard deviceStage == .checking else { return done(.failure(.refused)) }
        confirm(origin) { answer in
            guard case .success = answer, self.deviceStage == .approved, let current = self.live(),
                current.token == credential.token else { return done(.failure(.refused)) }
            done(.success(current))
        }
    }
}
