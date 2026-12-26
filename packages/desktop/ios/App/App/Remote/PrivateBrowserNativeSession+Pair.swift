import Foundation

/// First-use 6-digit `browserPair` admission code exchange for a new viewer device key.
extension PrivateBrowserNativeSession {
    func runPairExchange() {
        guard let current = record, let sessionId = activeId,
            let account = activeAccount, let hostId = activeHostId,
            let deviceKey = PrivateBrowserViewerCode.devicePublicKey(secret: current.deviceSecret)
        else { return failOpen(.failed("Viewer device key is unavailable.")) }
        let deviceNumber = PrivateBrowserViewerCode.randomNumber()
        let commitment = PrivateBrowserViewerCode.commitment(deviceNumber: deviceNumber)
        sendPair(["commitment": commitment]) { [weak self] result in
            guard let self, self.activeId == sessionId else { return }
            guard case .success(let value) = result,
                let hostNumber = (value as? [String: Any])?["number"] as? String,
                PrivateBrowserViewerCode.validHostNumber(hostNumber)
            else { return self.failOpen(.failed("The computer sent no usable pairing number.")) }
            self.sendPair(["number": deviceNumber]) { [weak self] reveal in
                guard let self, self.activeId == sessionId else { return }
                guard case .success = reveal else { return self.failOpen(.failed("Pairing code exchange failed.")) }
                let parts = PrivateBrowserViewerCode.Parts(
                    hostKey: current.hostKey, deviceKey: deviceKey,
                    hostNumber: hostNumber, deviceNumber: deviceNumber)
                self.config.vault.markShownCode(account: account, hostId: hostId)
                self.waitingCode = true
                self.onCode?(sessionId, PrivateBrowserViewerCode.code(parts))
            }
        }
    }

    func sendPair(_ input: [String: Any], done: @escaping RemoteRequests.Done) {
        guard let link = link else { return done(.failure(.failed("The browser connection closed."))) }
        switch requests.add(method: PrivateBrowserViewerCode.pairMethod, input: input, done: done) {
        case .failure(let failure): done(.failure(failure))
        case .success(let message):
            if !link.send(message) { done(.failure(.failed("The browser connection closed."))) }
        }
    }

    func dropLink() {
        handshake?.cancel()
        handshake = nil
        link?.delegate = nil
        link?.close()
        link = nil
        attachId = nil
    }

    func failOpen(_ failure: RemoteFailure) {
        let done = openCompletion
        openCompletion = nil
        teardown(notifyLost: false)
        done?(.failure(failure))
    }
}
