import AuthenticationServices
import Capacitor
import Foundation
import UIKit

/// The page's way to this phone's own Hub account, beside and apart from any paired computer.
/// The page is told a public status and the answers of project reads; the origin, the verifier,
/// the nonce and the session stay in HubAccountSession, and nothing of them is logged or handed
/// over. A build without `HarnessHubOrigin` says it is not configured and asks nobody.
@objc(HarnessAccountPlugin)
public class HarnessAccountPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "HarnessAccountPlugin"
    public let jsName = "HarnessAccount"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)
    ]

    static let sharedSession: HubAccountSession = {
        #if DEBUG && targetEnvironment(simulator)
        if previewLaunch {
            let preview = HubAccountSession(origin: hubOrigin, vault: PreviewVault())
            preview.accountEnded = {
                TrackerRefresh.session.endAccount()
                TrackerRefresh.viewerSession.endAccount()
            }
            return preview
        }
        #endif
        let session = HubAccountSession(origin: hubOrigin)
        session.accountEnded = {
            TrackerRefresh.session.endAccount()
            TrackerRefresh.viewerSession.endAccount()
        }
        return session
    }()

    private static var hubOrigin: URL? {
        HubAccountPolicy.origin(Bundle.main.object(forInfoDictionaryKey: HubAccountPolicy.infoKey))
    }

    static func storedSubject() -> String? {
        #if DEBUG && targetEnvironment(simulator)
        if previewLaunch {
            // RemoteSession asks from its own queue. Read the current actor without caching it.
            let preview = sharedSession
            return preview.queue.sync { preview.live()?.subject }
        }
        #endif
        guard let kept = HubAccountKeychain().load(), kept.origin == hubOrigin?.absoluteString,
            kept.expiresAt > Date() else { return nil }
        return kept.subject
    }

    private var session: HubAccountSession { Self.sharedSession }
    private var authentication: ASWebAuthenticationSession?
    private var authenticationState: String?

    /// Google sign-in uses the Hub in the system authentication session.
    override public func load() {
        #if DEBUG && targetEnvironment(simulator)
        if Self.previewLaunch { startPreviewApproval(); return }
        #endif
        session.open = { page in DispatchQueue.main.async { UIApplication.shared.open(page) } }
        session.deviceName = "Harness " + UIDevice.current.model
        session.authenticate = { [weak self] page, state in
            DispatchQueue.main.async { self?.authenticate(page, state: state) }
        }
        session.cancelAuthentication = { [weak self] in
            DispatchQueue.main.async { self?.authentication?.cancel() }
        }
    }

    private func authenticate(_ page: URL, state: String) {
        let callback: (URL?, Error?) -> Void = { [weak self] url, _ in
            DispatchQueue.main.async {
                guard let self = self, self.authenticationState == state else { return }
                self.authenticationState = nil
                self.authentication = nil
                self.session.browserReturned(url, state: state)
            }
        }
        let flow: ASWebAuthenticationSession
        if #available(iOS 17.4, *) {
            flow = ASWebAuthenticationSession(url: page, callback: .customScheme(HubAccountSession.googleScheme),
                completionHandler: callback)
        } else {
            flow = ASWebAuthenticationSession(url: page, callbackURLScheme: HubAccountSession.googleScheme,
                completionHandler: callback)
        }
        authenticationState = state
        authentication = flow
        flow.presentationContextProvider = self
        if !flow.start() { callback(nil, nil) }
    }
}

extension HarnessAccountPlugin {
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    @objc func status(_ call: CAPPluginCall) {
        #if DEBUG && targetEnvironment(simulator)
        if Self.previewLaunch { previewStatus(call); return }
        #endif
        session.status { HarnessAccountPlugin.settle(call, $0) }
    }

    @objc func connect(_ call: CAPPluginCall) {
        #if DEBUG && targetEnvironment(simulator)
        if Self.previewLaunch { call.reject("Preview sign-in already requested."); return }
        #endif
        let settle: HubAccountSession.Status = { HarnessAccountPlugin.settle(call, $0) }
        if call.getBool("google") == true { session.connectGoogle(settle) }
        else { session.connect(settle) }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        session.disconnect { HarnessAccountPlugin.settle(call, $0) }
    }

    /// One call of the project API, `{ method, path, query?, body? }`, answered with
    /// `{ status, contentType, data }`. The page names no origin and holds no credential.
    @objc func request(_ call: CAPPluginCall) {
        guard let input = HubAccountCall(call.options) else {
            return call.reject(HubAccountFailure.refused.message, HubAccountFailure.refused.code)
        }
        session.request(input) { result in
            switch result {
            case .success(let reply): call.resolve(reply.object)
            case .failure(let failure): call.reject(failure.message, failure.code)
            }
        }
    }

    private static func settle(_ call: CAPPluginCall, _ result: Result<[String: Any], HubAccountFailure>) {
        switch result {
        case .success(let status): call.resolve(status)
        case .failure(let failure): call.reject(failure.message, failure.code)
        }
    }
}

#if DEBUG && targetEnvironment(simulator)
/// A fresh, managed simulator launch only. A one-use FIFO carries the normal recovery
/// request in memory. No session, verifier or nonce crosses the native boundary.
private extension HarnessAccountPlugin {
    static var previewLaunch: Bool {
        hubOrigin?.absoluteString == "https://proof-0zrebk.dafuga-harness.pages.dev" &&
            ProcessInfo.processInfo.arguments.contains("-HarnessPreviewOwner")
    }

    // Only the native session holds the credential. A relaunch ends the test session.
    struct PreviewVault: HubAccountVault {
        func load() -> HubAccountCredential? { nil }
        func save(_ credential: HubAccountCredential) throws {}
        func wipe() {}
    }

    func previewStatus(_ call: CAPPluginCall) {
        let preview = session
        preview.queue.async {
            guard preview.credential != nil else {
                return call.resolve(["configured": true, "state": "signed-out"])
            }
            preview.status { HarnessAccountPlugin.settle(call, $0) }
        }
    }

    func startPreviewApproval() {
        let args = ProcessInfo.processInfo.arguments
        guard let index = args.firstIndex(of: "-HarnessPreviewOwner"),
            index + 1 < args.count, let id = UUID(uuidString: args[index + 1]) else { return }
        let path = FileManager.default.temporaryDirectory.appendingPathComponent(id.uuidString.lowercased()).path
        let fd = Darwin.open(path, O_WRONLY | O_NONBLOCK | O_NOFOLLOW)
        guard fd >= 0 else { return }
        let pipe = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        var info = stat()
        guard fstat(fd, &info) == 0, (info.st_mode & S_IFMT) == S_IFIFO,
            info.st_uid == getuid(), info.st_mode & 0o077 == 0, info.st_nlink == 1,
            unlink(path) == 0 else { return }
        // Use a dedicated session, so a renderer request cannot be selected for approval.
        let preview = session
        preview.connect { result in
            guard case .success = result, let pending = preview.handoff, !pending.usesBrowserReturn else { return }
            let request: [String: Any] = ["pid": getpid(), "handoffId": pending.handoffId,
                "userCode": pending.userCode, "expiresAt": pending.expiry]
            do { try pipe.write(contentsOf: JSONSerialization.data(withJSONObject: request)) }
            catch { return }
            self.waitForPreview(preview, pipe, 12)
        }
    }

    func waitForPreview(_ preview: HubAccountSession, _ pipe: FileHandle, _ remaining: Int) {
        guard remaining > 0 else { return }
        preview.queue.asyncAfter(deadline: .now() + 2) {
            preview.status { result in
                guard case .success(let status) = result else { return }
                if status["state"] as? String == "signed-in" {
                    DispatchQueue.main.async { self.webView?.reload() }
                    try? pipe.write(contentsOf: Data("{\"signedIn\":true}".utf8))
                } else if preview.handoff != nil {
                    self.waitForPreview(preview, pipe, remaining - 1)
                }
            }
        }
    }
}
#endif
