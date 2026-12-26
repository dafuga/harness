import Foundation

/// Link lifecycle, host identity pinning, and `browserPair` 6-digit admission loop.
extension PrivateBrowserNativeSession: RemoteLinkDelegate {
    func beginRound(sessionId: String, account: String, hostId: String) {
        guard activeId == sessionId else { return }
        guard round < Self.maxRounds else {
            return failOpen(.failed("The browser was not approved in time."))
        }
        round += 1
        if let cached = config.vault.load(account: account, hostId: hostId),
            cached.accountSubject == account
        {
            return connectRecord(cached, sessionId: sessionId, hostId: hostId)
        }
        config.pairHost(hostId, "iPhone") { [weak self] result in
            self?.queue.async {
                guard let self, self.activeId == sessionId else { return }
                switch result {
                case .failure(let failure): self.failOpen(failure)
                case .success(let paired):
                    do { try self.config.vault.save(paired, account: account, hostId: hostId) }
                    catch let failure as RemoteFailure { return self.failOpen(failure) }
                    catch { return self.failOpen(.failed("Could not store viewer pairing.")) }
                    self.connectRecord(paired, sessionId: sessionId, hostId: hostId)
                }
            }
        }
    }

    func connectRecord(_ candidate: RemoteRecord, sessionId: String, hostId: String) {
        guard activeId == sessionId else { return }
        guard PrivateBrowserViewerCode.hostIdentity(hostKey: candidate.hostKey) == hostId else {
            return failOpen(.failed("The Hub answered for a different computer."))
        }
        record = candidate
        dropLink()
        let next = config.makeLink(candidate, queue)
        next.delegate = self
        link = next
        let limit = DispatchWorkItem { [weak self, weak next] in
            guard let self, let next, self.link === next else { return }
            self.failOpen(.failed("The computer did not answer in time."))
        }
        handshake = limit
        queue.asyncAfter(deadline: .now() + RemoteLimits.handshakeSeconds, execute: limit)
        next.open()
    }

    func linkReady(_ link: RemoteLink, generation: Int) {
        guard link === self.link, var current = record else { return }
        if generation != current.generation {
            current.generation = generation
            record = current
            if let account = activeAccount, let hostId = activeHostId {
                try? config.vault.save(current, account: account, hostId: hostId)
            }
        }
        let id = UUID().uuidString.lowercased()
        let input: [String: Any] = [
            "protocol": 1,
            "client": ["kind": "ios", "name": String(current.deviceName.prefix(80))],
            "resume": NSNull()
        ]
        attachId = id
        if let data = RemoteCoding.json(["type": "request", "id": id, "method": "session.attach", "input": input]) {
            _ = link.send(data)
        }
    }

    func link(_ link: RemoteLink, received message: Data) {
        guard link === self.link, let object = RemoteCoding.object(message),
            object["type"] as? String == "response"
        else { return }
        if object["id"] as? String == attachId { return handleAttach(object) }
        _ = requests.answer(object)
    }

    func link(_ link: RemoteLink, closed closure: RemoteLinkClosure) {
        guard link === self.link else { return }
        dropLink()
        if admitted { return teardown(notifyLost: true) }
        if closure == .revoked, let account = activeAccount, let hostId = activeHostId {
            config.vault.wipe(account: account, hostId: hostId)
        }
        if waitingCode, let sessionId = activeId, let account = activeAccount, let hostId = activeHostId {
            waitingCode = false
            onCode?(sessionId, nil)
            return beginRound(sessionId: sessionId, account: account, hostId: hostId)
        }
        failOpen(.failed(closure == .hostOffline ? "The computer is offline." : "The browser connection closed."))
    }

    private func handleAttach(_ response: [String: Any]) {
        attachId = nil
        handshake?.cancel()
        guard response["ok"] as? Bool == true, let value = response["value"] as? [String: Any] else {
            let err = (response["error"] as? [String: Any])?["message"] as? String
            return failOpen(.failed(err ?? "Could not attach to the private browser."))
        }
        let methods = Set(value["methods"] as? [String] ?? [])
        if methods.contains(PrivateBrowserViewerCode.pairMethod) {
            return runPairExchange()
        }
        guard methods.contains("browserStatus"),
            let account = activeAccount, let hostId = activeHostId
        else { return failOpen(.failed("This computer does not offer a private browser.")) }
        guard config.vault.knowsShownCode(account: account, hostId: hostId) else {
            return failOpen(.failed("This computer skipped the pairing code. Nothing was opened."))
        }
        admitted = true
        let done = openCompletion
        openCompletion = nil
        if let sessionId = activeId { done?(.success(sessionId)) }
    }
}
