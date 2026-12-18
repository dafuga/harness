import Foundation

struct CloudGrant: Decodable, Identifiable {
    enum Status: String, Decodable { case pending, approved }
    let id: String
    let code: String
    let node: String
    let expiresAt: Int64
    let pairUntil: Int64
    let status: Status

    func live(_ now: Int64) -> Bool {
        node == "claude-cloud" && UUID(uuidString: id)?.uuidString.lowercased() == id &&
            code.utf8.count == 6 && code.utf8.allSatisfy { (48...57).contains($0) } &&
            expiresAt > now && expiresAt <= now + 86_460_000 &&
            (status == .approved || pairUntil > now)
    }
}

private final class NoCloudRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@available(iOS 17.0, *)
@MainActor
struct CloudGrants {
    enum Action: String { case approve, deny, revoke }
    private struct Listing: Decodable { let requests: [CloudGrant] }
    private struct Receipt: Decodable { let ok: Bool }
    let post: (URLRequest) async throws -> Data

    static func endpoint(_ testHost: String?) throws -> URL {
        guard let testHost, !testHost.isEmpty else {
            return URL(string: "https://dafuga-harness.pages.dev/api/cloud-grants/")!
        }
        let labels = testHost.components(separatedBy: ".")
        guard labels.count == 4, labels.first == "harness-tracker-hub-duet-test",
              labels.suffix(2) == ["workers", "dev"], !labels[1].isEmpty,
              labels[1].utf8.allSatisfy({ (97...122).contains($0) || (48...57).contains($0) || $0 == 45 }),
              let url = URL(string: "https://\(testHost)/api/cloud-grants/")
        else { throw BrokerError.invalidOrigin }
        return url
    }

    static let live = CloudGrants { request in
        #if os(iOS)
        if request.url?.host == "harness-tracker-hub-duet-test.danielfugere28.workers.dev" {
            guard let path = request.url?.path, let body = request.httpBody else { throw BrokerError.invalidRequest }
            return try await PrimaryBrowserAccess.post(path, body: body)
        }
        #endif
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request, delegate: NoCloudRedirect())
        guard let http = response as? HTTPURLResponse else { throw BrokerError.transport }
        guard http.statusCode == 200 else { throw BrokerError(httpStatus: http.statusCode) }
        return data
    }

    func list(_ now: Int64, sign: (Data) throws -> Data) async throws -> [CloudGrant] {
        let data = try await submit("list", [("timestamp", now)], sign)
        let rows = try JSONDecoder().decode(Listing.self, from: data).requests
        guard Set(rows.map(\.id)).count == rows.count else { throw BrokerError.malformedResponse }
        return rows.filter { $0.live(now) }
    }

    func send(_ action: Action, _ row: CloudGrant, _ now: Int64, sign: (Data) throws -> Data) async throws {
        guard row.live(now), (action == .revoke) == (row.status == .approved) else { throw BrokerError.expired }
        var fields: [(String, Any)] = [("id", row.id)]
        if action != .revoke { fields += [("code", row.code), ("expiresAt", row.expiresAt)] }
        let data = try await submit(action.rawValue, fields, sign)
        guard try JSONDecoder().decode(Receipt.self, from: data).ok else { throw BrokerError.invalidRequest }
    }

    private func submit(_ action: String, _ fields: [(String, Any)], _ sign: (Data) throws -> Data) async throws -> Data {
        let input: [Any] = ["cloud-grants-v1", action] + fields.map { $0.1 }
        var body = Dictionary(uniqueKeysWithValues: fields)
        body["signature"] = try BrokerProtocol.base64url(sign(JSONSerialization.data(withJSONObject: input)))
        let endpoint = try Self.endpoint(Bundle.main.infoDictionary?["HarnessCloudGrantTestHost"] as? String)
        var request = URLRequest(url: endpoint.appendingPathComponent(action), timeoutInterval: 10)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        return try await post(request)
    }
}
