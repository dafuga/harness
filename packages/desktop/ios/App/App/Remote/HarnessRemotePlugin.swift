import Capacitor
import Foundation
import LocalAuthentication
import SafariServices
import UIKit

/// The one bridge between the page and this phone's connection to a computer. The page gets a
/// state, answers and events; the socket, the keys, the credential and the saved copies stay
/// on this side, and nothing of them is logged or handed over.
@objc(HarnessRemotePlugin)
public class HarnessRemotePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HarnessRemotePlugin"
    public let jsName = "HarnessRemote"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "computers", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connectAccountComputer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openProviderApproval", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "trackerTool", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshTracker", returnType: CAPPluginReturnPromise)
    ]

    private let session = TrackerRefresh.session

    override public func load() {
        session.onStatus = { [weak self] status in self?.notifyListeners("status", data: status) }
        session.onEvent = { [weak self] event in self?.notifyListeners("event", data: event) }
        session.start()
    }

    @objc func openProviderApproval(_ call: CAPPluginCall) {
        guard let value = call.getString("url"), let url = Self.providerApprovalURL(value) else {
            return call.reject("Invalid provider approval page.")
        }
        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController,
                  presenter.presentedViewController == nil else {
                return call.reject("Could not open the provider approval page.")
            }
            presenter.present(SFSafariViewController(url: url), animated: true) { call.resolve() }
        }
    }

    private static func providerApprovalURL(_ raw: String) -> URL? {
        guard raw.utf8.count <= 1024, let page = URLComponents(string: raw),
              page.scheme == "https", let host = page.host,
              page.user == nil, page.password == nil, page.port == nil, page.fragment == nil else { return nil }
        switch host {
        case "auth.openai.com": return page.path == "/codex/device" && page.query == nil ? page.url : nil
        case "github.com": return page.path == "/login/device" && page.query == nil ? page.url : nil
        case "www.google.com": return page.path == "/device" && page.query == nil ? page.url : nil
        case "www.npmjs.com": return npmLoginPage(page) ? page.url : nil
        case "claude.com": return claudeLoginPage(page, path: "/cai/oauth/authorize") ? page.url : nil
        case "claude.ai", "platform.claude.com", "auth.claude.com":
            return claudeLoginPage(page, path: "/oauth/authorize") ? page.url : nil
        default: return nil
        }
    }

    private static func npmLoginPage(_ page: URLComponents) -> Bool {
        let path: String
        if page.path == "/login", let pairs = page.queryItems, pairs.count == 1, pairs[0].name == "next" {
            path = pairs[0].value ?? ""
        } else if page.query == nil {
            path = page.path
        } else { return false }
        return path.range(of: "^/login/cli/[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$",
                          options: .regularExpression) != nil
    }

    private static func claudeLoginPage(_ page: URLComponents, path: String) -> Bool {
        let allowed: Set<String> = ["code", "client_id", "response_type", "redirect_uri", "scope",
                                    "code_challenge_method", "code_challenge", "state"]
        let callbacks: Set<String> = ["https://platform.claude.com/oauth/code/callback",
                                      "https://platform.claude.com/auth/code/callback",
                                      "https://console.anthropic.com/oauth/code/callback"]
        guard page.path == path, let pairs = page.queryItems, pairs.count == allowed.count,
              Set(pairs.map(\.name)) == allowed else { return false }
        return pairs.contains { $0.name == "redirect_uri" && callbacks.contains($0.value ?? "") }
    }

    @objc func trackerTool(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let input = call.options["input"] as? [String: Any] else {
            return call.reject(RemoteFailure.invalid.message, RemoteFailure.invalid.code)
        }
        let writes = ["tracker_note", "tracker_flag", "tracker_answer", "tracker_done", "tracker_remind",
                      "tracker_discard_write"]
        if writes.contains(name) {
            confirmTrackerWrite(String(name.dropFirst(8)), input: input, call: call)
        } else {
            session.trackerTool(name, input: input) { call.resolve($0) }
        }
    }

    private func confirmTrackerWrite(_ action: String, input: [String: Any], call: CAPPluginCall) {
        session.prepareTrackerWrite(action, input: input) { [weak self] result in
            DispatchQueue.main.async {
                guard let self = self else { return call.reject("The write could not be confirmed.") }
                switch result {
                case .failure(let failure):
                    call.resolve(self.session.trackerWriteReply(code: failure.rawValue))
                case .success(let confirmation):
                    self.presentTrackerWrite(confirmation, call: call)
                }
            }
        }
    }

    @MainActor
    private func presentTrackerWrite(_ confirmation: TrackerReplicaConfirmation, call: CAPPluginCall) {
        guard let presenter = bridge?.viewController, presenter.presentedViewController == nil,
            UIApplication.shared.applicationState == .active
        else { return call.resolve(session.trackerWriteReply(code: "unavailable")) }
        let intent = confirmation.intent
        let choice = intent.option.map { "Option \($0): " + intent.text }
        let message = [confirmation.itemTitle, confirmation.question, choice ?? Self.readable(intent)]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "\n\n")
        let verb = intent.action == "remind" ? "snooze" : intent.action
        let title = confirmation.discard ? "Discard queued Tracker write" : "Queue Tracker " + verb
        let button = confirmation.discard ? "Discard" : "Queue " + verb
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [session] _ in
            call.resolve(session.trackerWriteReply(code: "cancelled"))
        })
        alert.addAction(UIAlertAction(title: button, style: confirmation.discard ? .destructive : .default) { [session] _ in
            self.confirmedByOwner(confirmation) { allowed in
                guard allowed else { return call.resolve(session.trackerWriteReply(code: "cancelled")) }
                session.confirmTrackerWrite(confirmation) { call.resolve($0) }
            }
        })
        presenter.present(alert, animated: true)
    }

    /// A snooze's text is a time, shown in the phone's own format.
    private static func readable(_ intent: TrackerReplicaIntent) -> String {
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard intent.action == "remind", let time = parser.date(from: intent.text) else { return intent.text }
        return "Until " + DateFormatter.localizedString(from: time, dateStyle: .medium, timeStyle: .short)
    }

    /// Deploy, money and secret asks need Face ID (or the passcode) on top of the confirm dialog.
    private func confirmedByOwner(_ confirmation: TrackerReplicaConfirmation, done: @escaping (Bool) -> Void) {
        guard let kind = confirmation.confirm, !confirmation.discard else { return done(true) }
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else { return done(false) }
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Confirm this \(kind) answer") { allowed, _ in
            DispatchQueue.main.async { done(allowed) }
        }
    }

    @objc func refreshTracker(_ call: CAPPluginCall) {
        session.refreshTracker()
        call.resolve()
    }

    @objc func status(_ call: CAPPluginCall) {
        session.status { call.resolve($0) }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        session.disconnect { call.resolve($0) }
    }

    /// An answer says whether it is a saved copy: `cachedAt` is the time it was kept, or null.
    @objc func request(_ call: CAPPluginCall) {
        guard let method = call.getString("method") else {
            return call.reject(RemoteFailure.invalid.message, RemoteFailure.invalid.code)
        }
        let input = call.options["input"] as? [String: Any] ?? [:]
        session.request(method: method, input: input) { result in
            switch result {
            case .success(let answer):
                call.resolve(["value": answer.value, "cachedAt": answer.cachedAt ?? NSNull()])
            case .failure(let failure): call.reject(failure.message, failure.code)
            }
        }
    }
}

extension HarnessRemotePlugin {
    @objc func computers(_ call: CAPPluginCall) {
        HarnessAccountPlugin.sharedSession.computers { result in
            switch result {
            case .success(let computers): call.resolve(["computers": computers])
            case .failure(let failure): call.reject(failure.message, failure.code)
            }
        }
    }

    @objc func connectAccountComputer(_ call: CAPPluginCall) {
        guard let hostId = call.getString("hostId"), let name = RemotePairing.deviceName(call.getString("deviceName"))
        else { return call.reject(RemoteFailure.invalid.message, RemoteFailure.invalid.code) }
        HarnessAccountPlugin.sharedSession.computerPairing(hostId, name: name) { result in
            switch result {
            case .failure(let failure): call.reject(failure.message, failure.code)
            case .success(let input):
                self.session.pair(input) { paired in
                    switch paired {
                    case .success(let status): call.resolve(status)
                    case .failure(let failure): call.reject(failure.message, failure.code)
                    }
                }
            }
        }
    }
}
