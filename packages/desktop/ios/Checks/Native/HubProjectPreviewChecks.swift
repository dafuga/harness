import Foundation

// Hardening checks for Hub project preview policy and request serialization (no Origin header).
private let previewOrigin = URL(string: "https://hub.example.invalid")!
private let previewBase = "/api/projects/nudge/"
private let previewOpen = Data(#"{"expectedRevision":"rev-1","idempotencyKey":"open-key-1"}"#.utf8)
private let previewCreate = Data(
    #"{"commentId":"c-1","partId":"Card","pageId":"Home","versionId":"staging::1","body":"Note","expectedRevision":"rev-1","host":"preview.example.test","sendToSession":true,"compareVersion":"p:abc"}"#.utf8
)
private let previewReply = Data(
    #"{"body":"Done","expectedRevision":"rev-1","host":"preview.example.test","idempotencyKey":"reply-key-1"}"#.utf8
)

private func previewHardeningBlocked() -> [HubAccountCall] {
    let badBool = Data(#"{"commentId":"c-1","partId":"Card","pageId":"Home","versionId":"v1","body":"Note","expectedRevision":"r","sendToSession":1}"#.utf8)
    let badHost = Data(#"{"body":"Done","expectedRevision":"r","host":"https://evil.example"}"#.utf8)
    let shortKey = Data(#"{"expectedRevision":"r","idempotencyKey":"short"}"#.utf8)
    let longBody = Data("{\"body\":\"\(String(repeating: "x", count: 4001))\",\"expectedRevision\":\"r\"}".utf8)
    let longTitle = Data("{\"commentId\":\"c-1\",\"partId\":\"Card\",\"pageId\":\"Home\",\"versionId\":\"v1\",\"title\":\"\(String(repeating: "t", count: 161))\",\"body\":\"Note\",\"expectedRevision\":\"r\"}".utf8)
    let nonStringOpt = Data(#"{"body":"Done","expectedRevision":"r","idempotencyKey":12345678}"#.utf8)
    return [
        HubAccountCall(method: "GET", path: "/api/projects/foo..bar/apps"),
        HubAccountCall(method: "GET", path: previewBase + "comments/%2e%2e/reply"),
        HubAccountCall(method: "GET", path: previewBase + "comments/%20/reply"),
        HubAccountCall(method: "GET", path: previewBase + "apps\\builds"),
        HubAccountCall(method: "GET", path: previewBase + "apps#frag"),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["version": "v1", "host": "https://evil.example"]),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["version": String(repeating: "v", count: 65)]),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["version": "v1", "part": String(repeating: "p", count: 121)]),
        HubAccountCall(method: "GET", path: previewBase + "comments", query: ["version": "v1", "page": "bad\npage"]),
        HubAccountCall(method: "POST", path: previewBase + "apps/builds/v1..2/open", body: previewOpen),
        HubAccountCall(method: "POST", path: previewBase + "comments/c..1/reply", body: previewReply),
        HubAccountCall(method: "POST", path: previewBase + "apps/builds/v2/open", body: shortKey),
        HubAccountCall(method: "POST", path: previewBase + "comments", body: badBool),
        HubAccountCall(method: "POST", path: previewBase + "comments", body: longTitle),
        HubAccountCall(method: "POST", path: previewBase + "comments/c-1/reply", body: badHost),
        HubAccountCall(method: "POST", path: previewBase + "comments/c-1/reply", body: longBody),
        HubAccountCall(method: "POST", path: previewBase + "comments/c-1/reply", body: nonStringOpt),
        HubAccountCall(method: "GET", path: previewBase + "platforms", query: ["x": "1"]),
        HubAccountCall(method: "GET", path: previewBase + "platforms", body: previewOpen),
        HubAccountCall(method: "GET", path: "/api/projects/foo..bar/platforms"),
        HubAccountCall(method: "POST", path: previewBase + "platforms", body: previewOpen),
        HubAccountCall(method: "GET", path: "/api/projects/nudge/catalog"),
        HubAccountCall(method: "GET", path: "/api/projects/nudge/catalog/home-1.png"),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog", query: ["x": "1"]),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog/a.png", query: ["x": "1"]),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog", body: previewOpen),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog/Home.png"),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog/a_1.png"),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog/a..b.png"),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog/\(String(repeating: "a", count: 101)).png"),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog/%61.png"),
        HubAccountCall(method: "GET", path: "/api/projects/harness/catalog/a.jpg"),
        HubAccountCall(method: "POST", path: "/api/projects/harness/catalog", body: previewOpen),
        HubAccountCall(method: "POST", path: "/api/projects/harness/catalog/a.png", body: previewOpen)
    ]
}

func projectPreviewHardeningChecks() {
    let validGet = HubAccountCall(
        method: "GET", path: previewBase + "comments",
        query: ["version": "staging::1", "host": "preview.example.test", "page": "Home", "part": "Card"])
    let validPlatforms = HubAccountCall(method: "GET", path: previewBase + "platforms")
    let validCatalog = HubAccountCall(method: "GET", path: "/api/projects/harness/catalog")
    let validShot = HubAccountCall(method: "GET", path: "/api/projects/harness/catalog/\(String(repeating: "a", count: 100)).png")
    let validPost = HubAccountCall(method: "POST", path: previewBase + "comments", body: previewCreate)
    let validReply = HubAccountCall(method: "POST", path: previewBase + "comments/c-1/reply", body: previewReply)
    let validOpen = HubAccountCall(method: "POST", path: previewBase + "apps/builds/v2/open", body: previewOpen)
    check([validGet, validPlatforms, validCatalog, validShot, validPost, validReply, validOpen].allSatisfy(HubAccountPolicy.allowed),
          "preview: valid preview GET/POST payloads pass strict policy")
    check(previewHardeningBlocked().allSatisfy { !HubAccountPolicy.allowed($0) },
          "preview: traversal, percent escapes, bad query bounds, bad host, and typed/bounded POST violations fail closed")
    let postReq = HubAccountPolicy.request(previewOrigin, validPost, token: hubToken)
    let getReq = HubAccountPolicy.request(previewOrigin, validGet, token: hubToken)
    let url = getReq?.url?.absoluteString ?? ""
    check(postReq?.value(forHTTPHeaderField: "Origin") == nil && getReq?.value(forHTTPHeaderField: "Origin") == nil,
          "preview: native requests omit browser Origin header")
    check(postReq?.value(forHTTPHeaderField: "Authorization") == "Bearer \(hubToken)"
        && url.contains("version=staging%3A%3A1") && !url.contains(hubToken),
        "preview: query is encoded whole and token stays in Authorization header")
    let bench = AccountBench()
    let signedOut = try? bench.status()?.get()
    check(signedOut?["projectPreviewHost"] == nil,
          "preview: signed-out status omits projectPreviewHost")
    bench.signIn()
    let signedIn = try? bench.status()?.get()
    check(signedIn?["projectPreviewHost"] as? String == previewOrigin.host?.lowercased(),
          "preview: signed-in status reports lowercase trusted Hub hostname")
    let ended = try? bench.disconnect()?.get()
    check(ended?["projectPreviewHost"] == nil,
          "preview: disconnect clears projectPreviewHost")
}
