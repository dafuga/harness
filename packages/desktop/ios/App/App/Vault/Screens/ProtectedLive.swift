#if targetEnvironment(simulator)
import CryptoKit
import SwiftUI

@available(iOS 17.0, *)
enum ProtectedLive {
    static let run = ProcessInfo.processInfo.environment["PROFILE_RUN"] ?? ""
    static let enabled = run.range(of: "^[a-f0-9]{32}$", options: .regularExpression) != nil
    static let prefix = "test/" + run + "/"
    static let origin = URL(string: "https://dafuga-harness.pages.dev")!
    static let session = HubAccountSession(origin: origin, vault: HubAccountKeychain(service: "com.dafuga.harness.test." + run))
    static let documents = URL.documentsDirectory
    static func cloudStep(_ step: String) {
        guard enabled else { return }
        try? Data(step.utf8).write(to: documents.appending(path: "cloud-poll"), options: .atomic)
    }

    static func cloud(_ status: Int, _ data: Data) {
        guard enabled else { return }
        let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        let count = (value?["requests"] as? [Any])?.count ?? -1
        let stage = "cloud-\(status)-rows-\(count)"
        try? Data(stage.utf8).write(to: documents.appending(path: "cloud-stage"), options: .atomic)
    }

    static func trace(_ stage: String) {
        guard enabled else { return }
        try? Data(stage.utf8).write(to: documents.appending(path: "profile-stage"), options: .atomic)
    }

    private static func encode(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    @MainActor static func present(_ host: UIViewController) {
        let proof = SymmetricKey(size: .bits256).withUnsafeBytes { encode(Data($0)) }
        let hash = encode(Data(SHA256.hash(data: Data(proof.utf8))))
        do { try Data(hash.utf8).write(to: documents.appending(path: "profile-verifier"), options: .atomic) }
        catch { return }
        let login = ProfileLogin(proof: proof) {
            host.dismiss(animated: false) { HarnessVaultPlugin.present(on: host) }
        }
        host.present(UIHostingController(rootView: login), animated: false)
    }

    static func login(_ proof: String) async throws {
        let call = HubAccountCall(method: "POST", path: "/api/protected-browser",
                                  query: ["path": prefix + "login"], body: Data("{}".utf8))
        let reply: HubAccountReply = try await withCheckedThrowingContinuation { continuation in
            session.queue.async { session.send(call, origin, proof) { continuation.resume(with: $0) } }
        }
        struct Login: Decodable { let credential: String }
        guard reply.status == 200 else { throw BrokerError(httpStatus: reply.status) }
        let token = try JSONDecoder().decode(Login.self, from: reply.data).credential
        try session.vault.save(HubAccountCredential(origin: origin.absoluteString, subject: "google-110000000000000000001",
            name: "Protected browser TEST", email: "protected-browser-e2e@example.invalid",
            token: token, expiresAt: Date().addingTimeInterval(360)))
    }
}

@available(iOS 17.0, *)
private struct ProfileLogin: View {
    let proof: String
    let done: () -> Void
    @State private var state = "Preparing TEST sign-in"
    var body: some View {
        Button(state) {
            Task {
                state = "Signing in"
                do { try await ProtectedLive.login(proof); done() }
                catch { state = "TEST login failed" }
            }
        }.disabled(state != "Sign in to Harness TEST").task {
            while !FileManager.default.fileExists(atPath: ProtectedLive.documents.appending(path: "profile-ready").path) {
                try? await Task.sleep(for: .milliseconds(250))
                if Task.isCancelled { return }
            }
            state = "Sign in to Harness TEST"
        }
    }
}

@available(iOS 17.0, *)
struct ProfileControls: View {
    @State private var action = "open"
    @State private var frame: UIImage?
    @State private var busy = false
    let labels = ["open": "Request browser access", "frame": "Live view", "takeover": "Take over",
                  "navigate": "Open test page", "input": "Control page", "lock": "Lock browser"]
    var body: some View {
        Section("Isolated TEST profile") {
            if let frame {
                Image(uiImage: frame).resizable().scaledToFit().frame(maxHeight: 180)
                    .accessibilityLabel("Chrome frame")
            }
            if let label = labels[action] {
                Button(label) { Task { await send() } }.disabled(busy)
            } else { Text(action) }
        }
    }

    private func send() async {
        busy = true
        defer { busy = false }
        do {
            let data = try await PrimaryBrowserAccess.post(action, body: Data("{}".utf8))
            struct Reply: Decodable { let next: String; let image: Data? }
            let reply = try JSONDecoder().decode(Reply.self, from: data)
            if action != "open" && action != "lock" {
                guard let image = reply.image, let decoded = UIImage(data: image) else { throw BrokerError.malformedResponse }
                frame = decoded
            } else { frame = nil }
            action = reply.next
        } catch { action = "Control failed" }
    }
}
#endif
