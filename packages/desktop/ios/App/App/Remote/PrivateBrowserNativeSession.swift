import Foundation

/// Native iOS viewer session for one private browser at a time.
/// Keys, pairing credentials, and the sealed relay WebSocket stay strictly on the native side.
final class PrivateBrowserNativeSession {
    typealias PairHost = (String, String, @escaping (Result<RemoteRecord, RemoteFailure>) -> Void) -> Void
    typealias MakeLink = (RemoteRecord, DispatchQueue) -> RemoteLink
    typealias OpenDone = (Result<String, RemoteFailure>) -> Void

    struct Config {
        let accountSubject: () -> String?
        let pairHost: PairHost
        let makeLink: MakeLink
        let vault: PrivateBrowserViewerVault
    }

    static let maxRounds = 5

    let queue = DispatchQueue(label: "com.dafuga.harness.remote.browser-viewer")
    let config: Config
    let requests: RemoteRequests
    var onCode: ((String, String?) -> Void)?
    var onLost: ((String) -> Void)?

    var activeId: String?
    var activeAccount: String?
    var activeHostId: String?
    var record: RemoteRecord?
    var link: RemoteLink?
    var attachId: String?
    var handshake: DispatchWorkItem?
    var admitted = false
    var round = 0
    var waitingCode = false
    var openCompletion: OpenDone?

    init(config: Config) {
        self.config = config
        self.requests = RemoteRequests(queue: queue)
    }

    func open(hostId: String, done: @escaping OpenDone) {
        queue.async {
            guard PrivateBrowserViewerCode.validHostId(hostId) else {
                return done(.failure(.failed("Computer address is invalid.")))
            }
            guard let subject = self.config.accountSubject(), !subject.isEmpty else {
                return done(.failure(.failed("Sign in first.")))
            }
            self.teardown(notifyLost: false)
            let sessionId = UUID().uuidString.lowercased()
            self.activeId = sessionId
            self.activeAccount = subject
            self.activeHostId = hostId
            self.round = 0
            self.openCompletion = done
            self.beginRound(sessionId: sessionId, account: subject, hostId: hostId)
        }
    }

    func request(
        sessionId: String, method: String, input: [String: Any],
        done: @escaping RemoteRequests.Done
    ) {
        queue.async {
            guard sessionId == self.activeId, self.admitted, let link = self.link else {
                return done(.failure(.failed("Private browser session is not connected.")))
            }
            guard let subject = self.config.accountSubject(), subject == self.activeAccount else {
                self.teardown(notifyLost: true)
                return done(.failure(.failed("Sign in first.")))
            }
            guard PrivateBrowserViewerCode.allowedMethods.contains(method) else {
                return done(.failure(.failed("This browser operation is not allowed.")))
            }
            switch self.requests.add(method: method, input: input, done: done) {
            case .failure(let failure): done(.failure(failure))
            case .success(let message):
                if !link.send(message) { self.requests.failAll(.failed("The browser connection closed.")) }
            }
        }
    }

    func close(sessionId: String? = nil) {
        queue.async {
            if let sessionId, sessionId != self.activeId { return }
            self.teardown(notifyLost: false)
        }
    }

    /// App backgrounding closes any active viewer session and notifies the page that it was lost.
    func background() {
        queue.async {
            self.teardown(notifyLost: true)
        }
    }

    /// Sign-out or account change immediately ends any active viewer session.
    func endAccount() {
        queue.async {
            self.teardown(notifyLost: true)
        }
    }

    func teardown(notifyLost: Bool) {
        let endedId = activeId
        let wasAdmitted = admitted
        let pending = openCompletion
        openCompletion = nil
        handshake?.cancel()
        handshake = nil
        link?.delegate = nil
        link?.close()
        link = nil
        attachId = nil
        admitted = false
        waitingCode = false
        record = nil
        activeId = nil
        activeAccount = nil
        activeHostId = nil
        requests.failAll(.failed("The browser connection closed."))
        pending?(.failure(.failed("The browser connection closed.")))
        if notifyLost, wasAdmitted, let endedId { onLost?(endedId) }
    }
}
