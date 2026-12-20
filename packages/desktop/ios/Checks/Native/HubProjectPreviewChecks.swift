import Foundation

// Policy and request serialization checks for Hub Apps, Builds and Comments preview routes.
// Reuses `hubToken` from HubAccountChecks.swift; zero network or keychain access.
private let previewOrigin = URL(string: "https://hub.example.invalid")!
private let previewBase = "/api/projects/nudge/"
private let openBody = Data(#"{"expectedRevision":"rev-1","idempotencyKey":"open-key-1"}"#.utf8)
private let createBody = Data(
    #"{"commentId":"c-1","partId":"Card","pageId":"Home","versionId":"staging::1","body":"Note","expectedRevision":"rev-1","host":"preview.example.test","sendToSession":true,"compareVersion":"p:abc"}"#.utf8
)
private let replyBody = Data(
    #"{"body":"Done","expectedRevision":"rev-1","host":"preview.example.test","idempotencyKey":"reply-key-1"}"#.utf8
)

private func previewAllowedCases() -> [HubAccountCall] {
    [
        HubAccountCall(method: "GET", path: previewBase + "apps"),
        HubAccountCall(method: "GET", path: previewBase + "apps/builds"),
        HubAccountCall(method: "GET", path: previewBase + "comments"),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["refresh": "1"]),
        HubAccountCall(
            method: "GET", path: previewBase + "comments",
            query: ["version": "staging::1", "host": "preview.example.test", "page": "Home", "part": "Card"]),
        HubAccountCall(method: "POST", path: previewBase + "apps/builds/v2/open", body: openBody),
        HubAccountCall(method: "POST", path: previewBase + "comments", body: createBody),
        HubAccountCall(method: "POST", path: previewBase + "comments/c-1/reply", body: replyBody)
    ]
}

private func previewBlockedCases() -> [HubAccountCall] {
    let badBool = Data(#"{"commentId":"c-1","partId":"Card","pageId":"Home","versionId":"v1","body":"Note","expectedRevision":"r","sendToSession":1}"#.utf8)
    let extraKey = Data(#"{"expectedRevision":"r","extra":"no"}"#.utf8)
    let badHost = Data(#"{"body":"Done","expectedRevision":"r","host":"https://evil.example"}"#.utf8)
    return [
        HubAccountCall(method: "GET", path: previewBase + "apps", query: ["url": "x"]),
        HubAccountCall(method: "GET", path: previewBase + "apps/builds", query: ["x": "1"]),
        HubAccountCall(method: "GET", path: previewBase + "apps", body: openBody),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["refresh": "1", "version": "v1"]),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["host": "preview.example.test"]),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["version": "v1", "token": "no"]),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["version": "v1", "host": "https://evil.example"]),
        HubAccountCall(method: "GET", path: previewBase + "../auth/status"),
        HubAccountCall(method: "GET", path: previewBase + "comments/%2e%2e/reply"),
        HubAccountCall(method: "POST", path: previewBase + "apps", body: openBody),
        HubAccountCall(method: "POST", path: previewBase + "comments", query: ["refresh": "1"], body: createBody),
        HubAccountCall(method: "POST", path: previewBase + "apps/builds/v2/open", body: extraKey),
        HubAccountCall(method: "POST", path: previewBase + "apps/builds/../open", body: openBody),
        HubAccountCall(method: "POST", path: previewBase + "comments", body: badBool),
        HubAccountCall(method: "POST", path: previewBase + "comments/c-1/reply", body: badHost),
        HubAccountCall(method: "POST", path: previewBase + "comments/../reply", body: replyBody),
        HubAccountCall(method: "POST", path: "/foo/bar/11111111-1111-4111-8111-111111111111/comments", body: createBody)
    ]
}

func projectPreviewPolicyChecks() {
    let allowed = previewAllowedCases()
    let blocked = previewBlockedCases()
    check(allowed.allSatisfy(HubAccountPolicy.allowed), "preview: allowlisted Apps, Builds and Comments calls pass")
    check(blocked.allSatisfy { !HubAccountPolicy.allowed($0) }, "preview: traversal, query injection, extra keys and wrong methods fail closed")
    let postReq = HubAccountPolicy.request(previewOrigin, allowed[6], token: hubToken)
    let getReq = HubAccountPolicy.request(previewOrigin, allowed[4], token: hubToken)
    let postOrigin = postReq?.value(forHTTPHeaderField: "Origin")
    let getOrigin = getReq?.value(forHTTPHeaderField: "Origin")
    let queryUrl = getReq?.url?.absoluteString ?? ""
    check(postOrigin == previewOrigin.absoluteString && getOrigin == nil,
          "preview: native POST sets exact configured Origin header; GET omits it")
    check(postReq?.value(forHTTPHeaderField: "Authorization") == "Bearer \(hubToken)"
        && queryUrl.contains("version=staging%3A%3A1") && !queryUrl.contains(hubToken),
        "preview: query is encoded whole and token stays in Authorization header")
}
