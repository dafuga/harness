import Capacitor
import UIKit

@objc(HarnessDictationPlugin)
public final class HarnessDictationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HarnessDictationPlugin"
    public let jsName = "HarnessDictation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnCallback),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    @MainActor private lazy var speech = AppleDictation()
    @MainActor private var current: CAPPluginCall?

    override public func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(didEnterBackground),
            name: UIApplication.didEnterBackgroundNotification, object: nil
        )
    }

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.end()
            guard let language = call.getString("lang"), language.utf8.count <= 80 else {
                call.resolve(["kind": "ended", "value": "Dictation language is unavailable."])
                return
            }
            call.keepAlive = true
            self.current = call
            self.speech.start(language: language) { [weak self] kind, value in
                if kind == "ended" { self?.end(value) }
                else { call.resolve(["kind": kind, "value": value ?? ""]) }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.end()
            call.resolve()
        }
    }

    @MainActor @objc private func didEnterBackground() {
        // Permission prompts may temporarily interrupt the foreground app.
        end()
    }

    @MainActor private func end(_ message: String? = nil) {
        speech.stop()
        guard let call = current else { return }
        current = nil
        call.keepAlive = false
        call.resolve(["kind": "ended", "value": message ?? ""])
        bridge?.releaseCall(call)
    }
}
