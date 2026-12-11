import Foundation

struct HubLoginApproval {
    let request: EnrollRequest
    let receipt: EnrollReceipt
    let pin: LoginClaimPin
    let entry: SealedChainEntry
}

/// The Hub session and the sealed chain must agree. Keep only the verified chain head on disk.
/// Scope keys remain in the account session and are reopened from HPKE grants after a restart.
struct HubLoginAdmission {
    static let pinName = "verified-ledger-head"
    let ledger: HubLoginLedger
    let store: HubLoginDeviceStore

    @available(iOS 17.0, macOS 14.0, *)
    func verify(pin: SealedChainPin?, _ done: @escaping (Result<EnrolledDevice, HubAccountFailure>) -> Void) throws {
        try ledger.readChain([]) { result in
            do {
                let entries = try result.get()
                let state = try SealedChain.verify(entries, account: ledger.credential.subject, pin: pin)
                let chain = (entries: entries, state: state)
                let approved = try approval(entries)
                guard let approved, (pin?.seq ?? -1) < approved.entry.seq else {
                    return try openGrants(chain, approval: approved, published: [], done)
                }
                try readPublication(approved) { result in
                    do { try openGrants(chain, approval: approved, published: result.get(), done) }
                    catch { done(.failure(error as? HubAccountFailure ?? .failed)) }
                }
            } catch { done(.failure(error as? HubAccountFailure ?? .failed)) }
        }
    }

    @available(iOS 17.0, macOS 14.0, *)
    private func openGrants(_ chain: (entries: [SealedChainEntry], state: SealedChainState), approval: HubLoginApproval?,
                            published: [SealedGrant], _ done: @escaping (Result<EnrolledDevice, HubAccountFailure>) -> Void) throws {
        try ledger.grants { result in
            do {
                let grants = try result.get()
                guard published.allSatisfy(grants.contains) else { return done(.failure(.refused)) }
                if let approval {
                    done(.success(try approval.request.accept(entries: chain.entries, grants: grants, approval: approval.receipt)))
                } else {
                    done(.success(try EnrolledDevice.open(chain.state, grants: grants, as: ledger.device)))
                }
            } catch { done(.failure(error as? HubAccountFailure ?? .failed)) }
        }
    }

    private func readPublication(_ approval: HubLoginApproval,
                                 _ done: @escaping (Result<[SealedGrant], HubAccountFailure>) -> Void) throws {
        let call = HubAccountCall(method: "GET", path: "/api/sync/v1/enroll/" + approval.pin.mailbox)
        try ledger.send(call) { result in
            do {
                let reply = try result.get()
                guard reply.status == 200 else { return done(.failure(.hub(reply))) }
                let mailbox = try EnrollMailbox(SealedJson.parse(reply.data))
                done(.success(try mailbox.verifyPublication(approval)))
            } catch { done(.failure(error as? HubAccountFailure ?? .failed)) }
        }
    }

    private func approval(_ entries: [SealedChainEntry]) throws -> HubLoginApproval? {
        let device = ledger.device
        if let genesis = entries.first, genesis.by == device.deviceId,
            store.load(LoginClaimPin.name) == nil, store.load(LoginEnrollmentNonce.name) == nil {
            if let local = try HubLoginBootstrap.saved(store), local.hash != genesis.hash {
                throw HubAccountFailure.refused
            }
            return nil
        }
        guard let claimData = store.load(LoginClaimPin.name), let openingData = store.load(LoginEnrollmentNonce.name)
        else { throw HubAccountFailure.refused }
        let claim = try JSONDecoder().decode(LoginClaimPin.self, from: claimData)
        let opening = try JSONDecoder().decode(LoginEnrollmentNonce.self, from: openingData)
        guard claim.sequence >= 0, claim.sequence < Int64(entries.count),
            entries[Int(claim.sequence)].hash == claim.head,
            let entry = entries.first(where: {
                $0.seq > claim.sequence && $0.by == claim.approver && $0.body["type"]?.text == "enroll" &&
                    $0.body["device"]?["deviceId"]?.text == device.deviceId
            })
        else { throw HubAccountFailure.refused }
        let receipt = EnrollReceipt(account: ledger.credential.subject,
                                    claim: EnrollClaim(approver: claim.approver, nonce: claim.nonce),
                                    approverSigningPublic: claim.signingKey, entryHash: entry.hash)
        let request = try EnrollRequest(device: device, nonce: opening.value)
        return HubLoginApproval(request: request, receipt: receipt, pin: claim, entry: entry)
    }
}

extension HubAccountSession {
    func verifyAdmission(_ device: SealedDevice, _ done: @escaping Status) {
        deviceStage = .checking
        enrolledDevice = nil
        guard #available(iOS 17.0, macOS 14.0, *), let credential = live() else { return done(.failure(.refused)) }
        let attempt = deviceCheck
        do {
            let ledger = HubLoginLedger(session: self, credential: credential, device: device)
            let keys = try HubLoginDeviceStore(credential, base: loginKeys)
            let pins = try HubLoginDeviceStore(credential, base: loginPins)
            let pin = try pins.load(HubLoginAdmission.pinName).map { try JSONDecoder().decode(SealedChainPin.self, from: $0) }
            try HubLoginAdmission(ledger: ledger, store: keys).verify(pin: pin) { result in
                guard self.deviceCheck == attempt, self.live() == credential else { return done(.failure(.superseded)) }
                do {
                    let accepted = try result.get()
                    if accepted.pin != pin { try pins.save(HubLoginAdmission.pinName, JSONEncoder().encode(accepted.pin)) }
                    self.enrolledDevice = accepted
                    self.deviceStage = .approved
                    self.refreshApprovalPush(device.deviceId)
                    done(.success(self.snapshot))
                } catch { done(.failure(error as? HubAccountFailure ?? .unkept)) }
            }
        } catch { done(.failure(error as? HubAccountFailure ?? .unkept)) }
    }
}

/// Kept only in the account queue. Apple can change the installation token on launch.
struct HubApprovalPushRegistration {
    var request: ((Int) -> Void)?
    var device: String?
    var available: Bool?
    var discovering = false
    var token: Data?
    var posted: Data?
}

extension HubAccountSession {
    private static let approvalPushPath = "/api/sync/v1/approval-apns"

    func refreshApprovalPush(_ device: String) {
        guard enrollmentPlatform == .iphone, deviceStage == .approved, let trigger = approvalPush.request,
            let origin, let credential = live() else { return }
        approvalPush.device = device
        if approvalPush.available == nil {
            discoverApprovalPush(device, origin, credential)
            return
        }
        guard approvalPush.available == true else { return }
        if let token = approvalPush.token {
            postApprovalPush(device, token, origin, credential)
        } else { trigger(generation) }
    }

    func receiveApprovalPushToken(_ token: Data) {
        queue.async {
            guard !token.isEmpty, token.count <= 256, let device = self.approvalPush.device else { return }
            self.approvalPush.token = token
            self.refreshApprovalPush(device)
        }
    }

    private func discoverApprovalPush(_ device: String, _ origin: URL, _ credential: HubAccountCredential) {
        guard !approvalPush.discovering else { return }
        approvalPush.discovering = true
        let attempt = generation
        var call = HubAccountCall(method: "GET", path: Self.approvalPushPath)
        call.device = device
        send(call, origin, credential.token) { result in
            guard self.generation == attempt else { return }
            self.approvalPush.discovering = false
            guard case .success(let reply) = result, reply.status == 200,
                let available = RemoteCoding.object(reply.data)?["available"] as? Bool else { return }
            self.approvalPush.available = available
            if available { self.refreshApprovalPush(device) }
        }
    }

    private func postApprovalPush(_ device: String, _ token: Data, _ origin: URL, _ credential: HubAccountCredential) {
        guard approvalPush.posted != token else { return }
        approvalPush.posted = token
        let attempt = generation
        let address = token.map { String(format: "%02x", $0) }.joined()
        var call = HubAccountCall(method: "POST", path: Self.approvalPushPath, body: RemoteCoding.json(["token": address]))
        call.device = device
        send(call, origin, credential.token) { result in
            guard self.generation == attempt, self.approvalPush.posted == token else { return }
            if case .success(let reply) = result, reply.status == 200,
                RemoteCoding.object(reply.data)?["subscribed"] as? Bool == true { return }
            self.approvalPush.posted = nil
        }
    }
}
