import BackgroundTasks
import Network
import UIKit

/// Delivers system wakeups to the same bounded sync used by the foreground app.
enum TrackerRefresh {
    static let session: RemoteSession = {
        let session = RemoteSession(account: HarnessAccountPlugin.storedSubject)
        session.useTrackerDoorbell(doorbell(on: session.queue))
        return session
    }()
    static let viewerSession: PrivateBrowserNativeSession = {
        let pairQueue = DispatchQueue(label: "com.dafuga.harness.remote.browser-viewer.pair")
        return PrivateBrowserNativeSession(config: .init(
            accountSubject: HarnessAccountPlugin.storedSubject,
            pairHost: { hostId, name, done in
                HarnessAccountPlugin.sharedSession.computerPairing(hostId, name: name) { result in
                    switch result {
                    case .failure(let failure):
                        done(.failure(RemoteFailure(code: failure.code, message: failure.message)))
                    case .success(let input):
                        let pairing = RemotePairing(input, queue: pairQueue)
                        pairing.start(done: done)
                    }
                }
            },
            makeLink: RemoteChannel.init,
            vault: PrivateBrowserViewerKeychain()
        ))
    }()
    private static let identifier = "com.dafuga.harness.tracker-refresh"
    private static let path = NWPathMonitor()

    /// Follows the notices of this phone's own Hub account; without a session it only waits.
    private static func doorbell(on queue: DispatchQueue) -> TrackerDoorbell {
        TrackerDoorbell(queue: queue) { done in
            HarnessAccountPlugin.sharedSession.liveRequest(device: HubAccountSession.syncDevice()) { request in
                done(request.map(TrackerDoorbellChannel.init))
            }
        }
    }

    static func register() {
        session.setTrackerForeground(false)
        path.start(queue: DispatchQueue(label: "com.dafuga.harness.tracker-path"))
        BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
            guard let refresh = task as? BGAppRefreshTask else {
                return task.setTaskCompleted(success: false)
            }
            let id = UUID()
            DispatchQueue.main.async { run(refresh, id: id) }
        }
    }

    static func foreground() {
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: identifier)
        session.setTrackerForeground(true)
        session.retryTrackerPush()
    }

    static func background() {
        viewerSession.background()
        session.setTrackerForeground(false)
        schedule()
    }

    static func push(_ completion: @escaping (UIBackgroundFetchResult) -> Void) {
        guard available else { return completion(.noData) }
        session.start()
        session.beginTrackerBackground { result in
            DispatchQueue.main.async {
                switch result {
                case .updated: completion(.newData)
                case .unchanged: completion(.noData)
                case .failed: completion(.failed)
                }
            }
        }
    }

    private static func run(_ task: BGAppRefreshTask, id: UUID) {
        session.start()
        schedule()
        guard available else { return task.setTaskCompleted(success: true) }
        session.beginTrackerBackground(id: id) { result in
            task.setTaskCompleted(success: result != .failed)
        }
        task.expirationHandler = { session.expireTrackerBackground(id) }
    }

    private static var available: Bool {
        let network = path.currentPath
        return UIApplication.shared.backgroundRefreshStatus == .available
            && !ProcessInfo.processInfo.isLowPowerModeEnabled && network.status == .satisfied
            && !network.isExpensive && !network.isConstrained
    }

    private static func schedule() {
        guard UIApplication.shared.backgroundRefreshStatus == .available else { return }
        session.status { status in
            let methods = status["methods"] as? [String] ?? []
            guard methods.contains(RemoteSession.trackerMethod) else { return }
            let request = BGAppRefreshTaskRequest(identifier: identifier)
            request.earliestBeginDate = Date().addingTimeInterval(30 * 60)
            try? BGTaskScheduler.shared.submit(request)
        }
    }
}
