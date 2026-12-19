import Foundation

/// Test processes never consult the user's Keychain.
private struct MemoryVault: HubAccountVault {
    let credential: HubAccountCredential
    func load() -> HubAccountCredential? { credential }
    func save(_ credential: HubAccountCredential) throws { throw HubAccountFailure.unkept }
    func wipe() {}
}

private struct FixtureTransport: HubAccountTransport {
    let token: String

    func send(_ request: URLRequest, done: @escaping HubAccountSession.Answer) {
        guard request.httpMethod == "POST", request.url?.path == "/api/protected-browser",
              request.value(forHTTPHeaderField: "Authorization") == "Bearer " + token,
              let url = request.url, url.host == "hub.test", url.scheme == "https",
              let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              query.count == 1, query.first?.name == "path", let path = query.first?.value,
              let body = request.httpBody, let reply = try? exchange(path, body)
        else { return done(.failure(.offline)) }
        done(.success(HubAccountReply(status: 200, contentType: "application/json", data: reply)))
    }
}

struct TestPinsPending: Error {}

final class TestAccount: @unchecked Sendable {
    static let shared = TestAccount()
    private var remote = false
    private let session: HubAccountSession?

    private init() {
        guard let data = try? exchange("session"),
              let fields = try? JSONDecoder().decode([String: String].self, from: data),
              let token = fields["credential"], token.utf8.count == 43,
              let origin = URL(string: fields["network"] == "cloudflare" ? "https://pf-jtyqcq-4657.danielfugere28.workers.dev" : "https://hub.test")
        else { session = nil; return }
        let credential = HubAccountCredential(origin: origin.absoluteString,
            subject: "google-110000000000000000001", name: "Test", email: "test@example.invalid",
            token: token, expiresAt: Date().addingTimeInterval(120))
        remote = fields["network"] == "cloudflare"
        session = HubAccountSession(origin: origin, vault: MemoryVault(credential: credential),
                                    transport: remote ? HubAccountHttp() : FixtureTransport(token: token))
    }

    func post(_ path: String, _ body: Data) throws -> Data {
        guard let session else { throw HubAccountFailure.signedOut }
        let ready = DispatchSemaphore(value: 0)
        var result: Result<HubAccountReply, HubAccountFailure>?
        session.protectedRequest(path, body: body) { result = $0; ready.signal() }
        guard ready.wait(timeout: .now() + 15) == .success, let reply = try result?.get(),
              reply.contentType.split(separator: ";").first == "application/json",
              reply.data.count <= 524288 else { throw HubAccountFailure.failed }
        if remote && path == "/api/cloud-grants/list" && reply.status == 403 { throw TestPinsPending() }
        if remote && reply.status != 200 { _ = try exchange("http-\(reply.status)") }
        guard reply.status == 200 else { throw HubAccountFailure.failed }
        if remote { _ = try exchange(path) }
        return reply.data
    }
}
