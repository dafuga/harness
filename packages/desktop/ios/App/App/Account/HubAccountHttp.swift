import Foundation

/// Which Hub this build asks, and what the page may ask of it. The origin is fixed when the app
/// is built (`HarnessHubOrigin` = `$(HARNESS_HUB_ORIGIN)` in Info.plist): nothing at run time
/// names another, and a build without one has no account at all.
enum HubAccountPolicy {
    static let infoKey = "HarnessHubOrigin"
    /// What a project is read for, and the two things written to it: comments and agent calls.
    private static let reads: Set<String> = [
        "snapshot", "entity", "history", "source", "threads", "image", "evidence", "artifact"
    ]
    private static let writes: Set<String> = ["comments", "agent"]
    private static let project = "\\A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\z"
    private static let field = "\\A[A-Za-z]{1,40}\\z"
    private static let plain = CharacterSet(
        charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")

    /// An exact https origin of another machine, written in its canonical form: no path, no user
    /// information, no query, no capital letters, and never this device.
    static func origin(_ value: Any?) -> URL? {
        guard let text = value as? String, let url = URL(string: text), url.scheme == "https",
            let host = url.host, !host.isEmpty, host == host.lowercased(), !local(host)
        else { return nil }
        let port = url.port.map { ":\($0)" } ?? ""
        return text == "https://\(host)\(port)" ? url : nil
    }

    /// The one owner-only tracker overview: a plain GET with no query and no body. Only this exact
    /// path is admitted, so no alias of it (trailing slash, escape, query text) is.
    private static let overview = "/api/tracker-overview"
    private static let outgoing = "/api/outgoing-drafts"
    private static let personal = "/api/hub-personal"
    private static let askDesign = "/api/hub-home/design"
    private static let prototypeImports = "/api/prototypes/imports"
    private static let slug = #"\A[a-z][a-z0-9-]{0,62}\z"#
    private static let hex64 = #"\A[a-f0-9]{64}\z"#

    /// The project list, the reads, media and evidence of one project, and its comments and
    /// agent calls, with the tracker overview. Sign-in, sign-out and every other route of the Hub
    /// are never asked for the page.
    static func allowed(_ call: HubAccountCall) -> Bool {
        if call.path == overview { return call.method == "GET" && call.query.isEmpty && call.body == nil }
        if call.path == askDesign {
            return call.method == "GET" && call.body == nil && call.query.count == 1
                && matches(call.query["id"] ?? "", #"\A[a-f0-9]{64}\z"#)
        }
        if call.path == prototypeImports { return allowedPrototypeImports(call) }
        if call.path == outgoing || call.path == personal {
            guard call.query.isEmpty else { return false }
            if call.method == "GET" { return call.body == nil }
            return call.method == "POST" && (1...96 * 1024).contains(call.body?.count ?? 0)
        }
        let parts = call.path.components(separatedBy: "/")
        guard parts.count >= 3, parts[0].isEmpty, parts[1] == "api", parts[2] == "projects",
            (call.body?.count ?? 0) <= HubAccountLimits.bodyBytes
        else { return false }
        if parts.count == 3 { return call.method == "GET" && call.body == nil && fields(call.query) }
        if parts.count == 5, matches(parts[3], project), fields(call.query) {
            if call.method == "GET", reads.contains(parts[4]) { return call.body == nil }
            if call.method == "POST", writes.contains(parts[4]) { return call.query.isEmpty }
        }
        return allowedProjectPreview(parts, call)
    }

    /// A request to the Hub: JSON, no cookie and no cache. A session travels in its header only,
    /// and every field is escaped whole, so that nothing in one is read as another.
    static func request(_ origin: URL, _ call: HubAccountCall, token: String?) -> URLRequest? {
        var parts = URLComponents()
        parts.scheme = "https"
        parts.host = origin.host
        parts.port = origin.port
        parts.path = call.path
        let query = call.query.sorted { $0.key < $1.key }.compactMap { item in
            item.value.addingPercentEncoding(withAllowedCharacters: plain).map { "\(item.key)=\($0)" }
        }
        if !query.isEmpty { parts.percentEncodedQuery = query.joined(separator: "&") }
        guard query.count == call.query.count, let url = parts.url, url.host == origin.host else { return nil }
        var request = URLRequest(
            url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: HubAccountLimits.seconds)
        request.httpMethod = call.method
        request.httpShouldHandleCookies = false
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body = call.body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if let token = token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        return request
    }

    private static func allowedPrototypeImports(_ call: HubAccountCall) -> Bool {
        if call.method == "GET" {
            guard call.body == nil else { return false }
            if call.query.isEmpty { return true }
            guard let project = call.query["project"], matches(project, slug) else { return false }
            if call.query.count == 1 { return true }
            guard call.query.count == 2 else { return false }
            if let history = call.query["history"] { return history == "1" }
            if let revision = call.query["revision"] { return matches(revision, hex64) }
            return false
        }
        guard call.method == "POST", call.query.isEmpty, let body = call.body,
            (1...HubAccountLimits.bodyBytes).contains(body.count),
            let object = RemoteCoding.object(body), object["action"] as? String == "comment"
        else { return false }
        return true
    }

    private static let previewSlug = #"\A[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}\z"#
    private static let previewVersion = #"\A[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}\z"#
    private static let previewCommentId = #"\A[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}\z"#
    private static let previewCommentKeys: Set<String> = ["version", "host", "part", "page"]

    private static func allowedProjectPreview(_ parts: [String], _ call: HubAccountCall) -> Bool {
        guard parts.count >= 5, matches(parts[3], previewSlug) else { return false }
        if parts.count == 5 && parts[4] == "apps" { return call.method == "GET" && call.query.isEmpty && call.body == nil }
        if parts.count == 6 && parts[4] == "apps" && parts[5] == "builds" { return call.method == "GET" && call.query.isEmpty && call.body == nil }
        if parts.count == 8 && parts[4] == "apps" && parts[5] == "builds" && parts[7] == "open" {
            return call.method == "POST" && matches(parts[6], previewVersion) && call.query.isEmpty
                && previewBody(call.body, required: ["expectedRevision"], allowed: ["expectedRevision", "idempotencyKey"])
        }
        if parts.count == 5 && parts[4] == "comments" {
            if call.method == "GET" { return call.body == nil && previewQuery(call.query) }
            return call.method == "POST" && call.query.isEmpty && previewBody(call.body,
                required: ["commentId", "partId", "pageId", "versionId", "body", "expectedRevision"],
                allowed: ["commentId", "partId", "pageId", "versionId", "title", "body", "expectedRevision", "host", "idempotencyKey", "sendToSession", "compareVersion"])
        }
        if parts.count == 7 && parts[4] == "comments" && parts[6] == "reply" {
            return call.method == "POST" && matches(parts[5], previewCommentId) && call.query.isEmpty
                && previewBody(call.body, required: ["body", "expectedRevision"], allowed: ["body", "expectedRevision", "host", "idempotencyKey"])
        }
        return false
    }

    private static func previewQuery(_ query: [String: String]) -> Bool {
        if query.isEmpty || query == ["refresh": "1"] { return true }
        guard let version = query["version"], !version.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        return query.allSatisfy {
            previewCommentKeys.contains($0.key) && !$0.value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                && $0.value.count <= HubAccountLimits.queryValue
        }
    }

    private static func previewBody(_ body: Data?, required: [String], allowed: Set<String>) -> Bool {
        guard let body = body, (1...HubAccountLimits.bodyBytes).contains(body.count),
            let obj = RemoteCoding.object(body), obj.keys.allSatisfy({ allowed.contains($0) }) else { return false }
        return required.allSatisfy {
            guard let text = obj[$0] as? String else { return false }
            return !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }

    static func matches(_ text: String, _ pattern: String) -> Bool {
        text.range(of: pattern, options: .regularExpression) != nil
    }

    private static func fields(_ query: [String: String]) -> Bool {
        query.count <= HubAccountLimits.queryItems
            && query.allSatisfy { matches($0.key, field) && $0.value.count <= HubAccountLimits.queryValue }
    }

    private static func local(_ host: String) -> Bool {
        ["localhost", "::1", "0.0.0.0"].contains(host) || host.hasPrefix("127.") || host.hasSuffix(".local")
    }
}

/// How the session reaches the Hub. The app's is URLSession; a check hands in its own, so that
/// no check reaches the network.
protocol HubAccountTransport {
    func send(_ request: URLRequest, done: @escaping (Result<HubAccountReply, HubAccountFailure>) -> Void)
}

/// The one HTTP client of the account: an ephemeral session with no cookie, cache or stored
/// credential. A redirect is never followed, so no header or body goes elsewhere, and an answer
/// stops being read at its limit.
final class HubAccountHttp: NSObject, HubAccountTransport, URLSessionDataDelegate {
    typealias Done = (Result<HubAccountReply, HubAccountFailure>) -> Void
    private struct Pending {
        let done: Done
        var status = 0
        var type = ""
        var data = Data()
        var redirected = false
        var large = false
    }

    /// Every delegate call and every change of `pending` happens here, one at a time.
    private let queue: OperationQueue = {
        let queue = OperationQueue()
        queue.maxConcurrentOperationCount = 1
        return queue
    }()
    private var pending: [Int: Pending] = [:]
    private lazy var session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        configuration.urlCredentialStorage = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = HubAccountLimits.seconds
        return URLSession(configuration: configuration, delegate: self, delegateQueue: queue)
    }()

    func send(_ request: URLRequest, done: @escaping Done) {
        let task = session.dataTask(with: request)
        queue.addOperation {
            self.pending[task.taskIdentifier] = Pending(done: done)
            task.resume()
        }
    }

    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
    ) {
        pending[task.taskIdentifier]?.redirected = true
        completionHandler(nil)
    }

    func urlSession(
        _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
    ) {
        let http = response as? HTTPURLResponse
        let large = response.expectedContentLength > Int64(HubAccountLimits.replyBytes)
        pending[dataTask.taskIdentifier]?.status = http?.statusCode ?? 0
        pending[dataTask.taskIdentifier]?.type = http?.value(forHTTPHeaderField: "Content-Type") ?? ""
        pending[dataTask.taskIdentifier]?.large = large
        completionHandler(large ? .cancel : .allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard var item = pending[dataTask.taskIdentifier] else { return }
        item.data.append(data)
        if item.data.count > HubAccountLimits.replyBytes {
            item.large = true
            item.data = Data()
            dataTask.cancel()
        }
        pending[dataTask.taskIdentifier] = item
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let item = pending.removeValue(forKey: task.taskIdentifier) else { return }
        item.done(Self.outcome(item, error))
    }

    private static func outcome(_ item: Pending, _ error: Error?) -> Result<HubAccountReply, HubAccountFailure> {
        if item.large { return .failure(.tooLarge) }
        if item.redirected || (300..<400).contains(item.status) { return .failure(.redirected) }
        guard error == nil, item.status >= 100 else { return .failure(.offline) }
        return .success(HubAccountReply(status: item.status, contentType: item.type, data: item.data))
    }
}
