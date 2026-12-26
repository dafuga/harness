import Capacitor
import Foundation

extension HarnessRemotePlugin {
    @objc func privateBrowserOpen(_ call: CAPPluginCall) {
        guard let hostId = call.getString("hostId") else {
            return call.reject(RemoteFailure.invalid.message, RemoteFailure.invalid.code)
        }
        viewer.open(hostId: hostId) { result in
            switch result {
            case .success(let sessionId): call.resolve(["sessionId": sessionId])
            case .failure(let failure): call.reject(failure.message, failure.code)
            }
        }
    }

    @objc func privateBrowserRequest(_ call: CAPPluginCall) {
        guard let sessionId = call.getString("sessionId"), let method = call.getString("method") else {
            return call.reject(RemoteFailure.invalid.message, RemoteFailure.invalid.code)
        }
        let input = call.options["input"] as? [String: Any] ?? [:]
        viewer.request(sessionId: sessionId, method: method, input: input) { result in
            switch result {
            case .success(let value): call.resolve(["value": value])
            case .failure(let failure): call.reject(failure.message, failure.code)
            }
        }
    }

    @objc func privateBrowserClose(_ call: CAPPluginCall) {
        viewer.close(sessionId: call.getString("sessionId"))
        call.resolve()
    }
}
