import Foundation

/// Allowlist for owner-scoped Hub Apps, Builds and Comments preview routes over the native session.
/// Enforces path, traversal, percent-encoding, query, and strict mutation body guards before sending.
enum HubAccountPreviewPolicy {
    private static let slug = #"\A[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}\z"#
    private static let version = #"\A[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}\z"#
    private static let commentId = #"\A[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}\z"#
    private static let catalogFile = #"\A[a-z0-9-]{1,100}\.png\z"#
    private static let commentQueryKeys: Set<String> = ["version", "host", "part", "page"]

    static func allowed(_ call: HubAccountCall) -> Bool {
        guard let parts = projectParts(call.path) else { return false }
        if call.method == "GET" { return allowedRead(parts.slug, parts.rest, call) }
        if call.method == "POST" { return allowedWrite(parts.rest, call) }
        return false
    }

    private static func projectParts(_ path: String) -> (slug: String, rest: [String])? {
        guard path.hasPrefix("/api/projects/"), !path.contains("%"), !path.contains("\\"),
            !path.contains("#"), !path.contains("?"), !hasControlOrSpace(path)
        else { return nil }
        let parts = path.components(separatedBy: "/")
        guard parts.count >= 5, parts[0].isEmpty, parts[1] == "api", parts[2] == "projects",
            segment(parts[3], slug)
        else { return nil }
        return (parts[3], Array(parts.dropFirst(4)))
    }

    private static func allowedRead(_ slug: String, _ rest: [String], _ call: HubAccountCall) -> Bool {
        guard call.body == nil else { return false }
        if rest == ["apps"] || rest == ["apps", "builds"] || rest == ["platforms"] { return call.query.isEmpty }
        if isCatalog(slug, rest) { return call.query.isEmpty }
        guard rest == ["comments"] else { return false }
        if call.query.isEmpty || call.query == ["refresh": "1"] { return true }
        guard call.query.keys.allSatisfy({ commentQueryKeys.contains($0) }),
            let ver = call.query["version"]?.trimmingCharacters(in: .whitespacesAndNewlines),
            !ver.isEmpty, ver.count <= 64, !hasControl(ver)
        else { return false }
        return call.query.allSatisfy { validQueryField($0.key, $0.value) }
    }

    private static func allowedWrite(_ rest: [String], _ call: HubAccountCall) -> Bool {
        guard call.query.isEmpty, let body = call.body,
            (1...HubAccountLimits.bodyBytes).contains(body.count),
            let object = RemoteCoding.object(body)
        else { return false }
        if rest.count == 4, rest[0] == "apps", rest[1] == "builds", rest[3] == "open" {
            return segment(rest[2], version) && HubAccountPreviewBody.buildOpen(object)
        }
        if rest == ["comments"] { return HubAccountPreviewBody.createComment(object) }
        if rest.count == 3, rest[0] == "comments", rest[2] == "reply" {
            return segment(rest[1], commentId) && HubAccountPreviewBody.replyComment(object)
        }
        return false
    }

    private static func validQueryField(_ key: String, _ raw: String) -> Bool {
        let value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty, raw.count <= HubAccountLimits.queryValue, !hasControl(raw) else { return false }
        if key == "host" { return HubAccountPreviewBody.hostname(value.lowercased()) }
        return value.count <= (key == "version" ? 64 : 120)
    }

    private static func segment(_ value: String, _ pattern: String) -> Bool {
        !value.contains("..") && HubAccountPolicy.matches(value, pattern)
    }

    private static func isCatalog(_ slug: String, _ rest: [String]) -> Bool {
        slug == "harness" && (rest == ["catalog"]
            || (rest.count == 2 && rest[0] == "catalog" && HubAccountPolicy.matches(rest[1], catalogFile)))
    }

    static func hasControl(_ text: String) -> Bool {
        text.unicodeScalars.contains { $0.value < 0x20 || $0.value == 0x7f }
    }

    private static func hasControlOrSpace(_ text: String) -> Bool {
        text.unicodeScalars.contains { $0.value <= 0x20 || $0.value == 0x7f }
    }
}

/// Strict JSON body validators mirroring `serveAppsGuard.ts` and `serveCommentsGuard.ts`.
enum HubAccountPreviewBody {
    private static let hostLabel = #"\A[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\z"#
    private static let ipv6 = #"\A\[[0-9a-f:]+\]\z"#
    private static let openKeys: Set<String> = ["expectedRevision", "idempotencyKey"]
    private static let replyKeys: Set<String> = ["body", "expectedRevision", "host", "idempotencyKey"]
    private static let createKeys: Set<String> = [
        "commentId", "partId", "pageId", "versionId", "title", "body",
        "expectedRevision", "host", "idempotencyKey", "sendToSession", "compareVersion"
    ]

    static func buildOpen(_ row: [String: Any]) -> Bool {
        keysAllowed(row, openKeys) && required(row, "expectedRevision", 64)
            && optional(row, "idempotencyKey", 8...128)
    }

    static func replyComment(_ row: [String: Any]) -> Bool {
        keysAllowed(row, replyKeys) && required(row, "body", 4000)
            && required(row, "expectedRevision", 64) && optionalHost(row)
            && optional(row, "idempotencyKey", 8...128)
    }

    static func createComment(_ row: [String: Any]) -> Bool {
        let requiredOk = required(row, "commentId", 120) && required(row, "partId", 120)
            && required(row, "pageId", 120) && required(row, "versionId", 64)
            && required(row, "body", 4000) && required(row, "expectedRevision", 64)
        let optionalOk = optional(row, "title", 0...160) && optionalHost(row)
            && optional(row, "idempotencyKey", 8...128) && optional(row, "compareVersion", 1...80)
            && optionalBool(row, "sendToSession")
        return keysAllowed(row, createKeys) && requiredOk && optionalOk
    }

    static func hostname(_ host: String) -> Bool {
        if HubAccountPolicy.matches(host, ipv6) { return true }
        return !host.isEmpty && host.count <= 253
            && host.components(separatedBy: ".").allSatisfy { HubAccountPolicy.matches($0, hostLabel) }
    }

    private static func keysAllowed(_ row: [String: Any], _ allowed: Set<String>) -> Bool {
        row.keys.allSatisfy { allowed.contains($0) }
    }

    private static func required(_ row: [String: Any], _ key: String, _ max: Int) -> Bool {
        guard let text = row[key] as? String else { return false }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return !trimmed.isEmpty && trimmed.count <= max && !HubAccountPreviewPolicy.hasControl(trimmed)
    }

    private static func optional(_ row: [String: Any], _ key: String, _ bounds: ClosedRange<Int>) -> Bool {
        guard let value = row[key] else { return true }
        guard let text = value as? String else { return false }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return bounds.contains(trimmed.count) && !HubAccountPreviewPolicy.hasControl(trimmed)
    }

    private static func optionalHost(_ row: [String: Any]) -> Bool {
        guard let value = row["host"] else { return true }
        guard let text = value as? String else { return false }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return trimmed.isEmpty || (trimmed.count <= 160 && hostname(trimmed))
    }

    private static func optionalBool(_ row: [String: Any], _ key: String) -> Bool {
        guard let value = row[key] else { return true }
        guard let number = value as? NSNumber else { return false }
        return CFGetTypeID(number) == CFBooleanGetTypeID()
    }
}
