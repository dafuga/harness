import Capacitor
import UIKit

@objc(HarnessDictationPlugin)
public class HarnessDictationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HarnessDictationPlugin"
    public let jsName = "HarnessDictation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private let speech = OnDeviceDictation()
    private var session: String?

    override public func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(background), name: UIApplication.didEnterBackgroundNotification, object: nil
        )
    }

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard UIApplication.shared.applicationState == .active,
                  let session = call.getString("session"), let language = call.getString("language") else {
                return call.reject("Dictation is unavailable.")
            }
            self.session = session
            self.speech.start(language: language) { [weak self] event in
                guard let self, self.session == session else { return }
                self.notifyListeners("speech", data: event.merging(["session": session]) { _, value in value })
            }
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.session == call.getString("session") { self.speech.stop() }
            call.resolve()
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.session == call.getString("session") { self.background() }
            call.resolve()
        }
    }

    @objc private func background() {
        speech.cancel()
        if let session { notifyListeners("speech", data: ["session": session, "kind": "end"]) }
        session = nil
    }
}
