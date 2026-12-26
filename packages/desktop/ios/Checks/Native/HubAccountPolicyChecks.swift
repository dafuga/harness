import Foundation

private func protectedSessionChecks() {
    let bench = AccountBench()
    let route = "/api/protected-browser"
    func relay() -> Result<HubAccountReply, HubAccountFailure>? {
        awaited { bench.session.protectedRequest("/v1/device/requests", body: Data("{}".utf8), done: $0) }
    }
    check(relay()?.refusal == .signedOut && bench.hub.seen.isEmpty, "protected: no call before login")
    bench.signIn()
    bench.hub.routes["POST " + route] = { _ in hubJSON(401, [:]) }
    let opened = bench.opened.count
    check(bench.request(route, "POST")?.refusal == .refused, "protected: inaccessible to the page")
    check((try? relay()?.get())?.status == 401 && bench.hub.bearer(route) == "Bearer " + hubToken,
          "protected: native session at Hub")
    check((try? relay()?.get())?.status == 401 && bench.opened.count == opened,
          "protected: broker denial preserves login without another sign-in")
    _ = bench.disconnect()
    check(relay()?.refusal == .signedOut && bench.hub.asked(route).count == 2, "protected: disconnected")
}

private func prototypeImportChecks(_ attachmentId: String) {
    let imports = "/api/prototypes/imports"
    let commentBody = Data(#"{"action":"comment","project":"elan","revision":"\#(attachmentId)","text":"Note","requestId":"11111111-1111-4111-8111-111111111111"}"#.utf8)
    let importBody = Data(#"{"action":"import","project":"elan","html":"<p>no</p>"}"#.utf8)
    let allowedImports = [
        HubAccountCall(method: "GET", path: imports),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan"]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "history": "1"]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "revision": attachmentId]),
        HubAccountCall(method: "POST", path: imports, body: commentBody)
    ]
    let blockedImports = [
        HubAccountCall(method: "GET", path: imports + "/"),
        HubAccountCall(method: "GET", path: imports, query: ["project": "BadSlug"]),
        HubAccountCall(method: "GET", path: imports, query: ["history": "1"]),
        HubAccountCall(method: "GET", path: imports, query: ["revision": attachmentId]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "history": "0"]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "history": "true"]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "revision": attachmentId.uppercased()]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "revision": String(repeating: "a", count: 63)]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "revision": "\(attachmentId)\n"]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "history": "1", "revision": attachmentId]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "x": "1"]),
        HubAccountCall(method: "GET", path: imports, query: ["project": "elan", "history": "1"], body: commentBody),
        HubAccountCall(method: "GET", path: imports, body: commentBody),
        HubAccountCall(method: "POST", path: imports, query: ["project": "elan"], body: commentBody),
        HubAccountCall(method: "POST", path: imports, query: ["project": "elan", "history": "1"], body: commentBody),
        HubAccountCall(method: "POST", path: imports, query: ["project": "elan", "revision": attachmentId], body: commentBody),
        HubAccountCall(method: "POST", path: imports, body: importBody),
        HubAccountCall(method: "POST", path: imports, body: Data("not-json".utf8)),
        HubAccountCall(method: "POST", path: imports, body: Data(count: HubAccountLimits.bodyBytes + 1))
    ]
    check(allowedImports.allSatisfy(HubAccountPolicy.allowed) && blockedImports.allSatisfy { !HubAccountPolicy.allowed($0) },
          "account: only exact owner prototype imports reads, history, revisions and bounded comment actions reach the Hub")
    let historyReq = HubAccountPolicy.request(hubOrigin, allowedImports[2], token: hubToken)
    let revReq = HubAccountPolicy.request(hubOrigin, allowedImports[3], token: hubToken)
    check(historyReq?.url?.absoluteString.hasSuffix("\(imports)?history=1&project=elan") == true
        && revReq?.url?.absoluteString.hasSuffix("\(imports)?project=elan&revision=\(attachmentId)") == true,
        "account: prototype history and revision queries serialize cleanly")
}

private func projectPreviewChecks() {
    let base = "/api/projects/nudge"
    let openBody = Data(#"{"expectedRevision":"rev-1","idempotencyKey":"open-key-1"}"#.utf8)
    let createBody = Data(#"{"commentId":"c1","partId":"Card","pageId":"Home","versionId":"prod::v1","body":"Hi","expectedRevision":"rev-1"}"#.utf8)
    let replyBody = Data(#"{"body":"Reply","expectedRevision":"rev-1"}"#.utf8)
    let allowed = [
        HubAccountCall(method: "GET", path: "\(base)/apps"),
        HubAccountCall(method: "GET", path: "\(base)/apps/builds"),
        HubAccountCall(method: "GET", path: "\(base)/comments"),
        HubAccountCall(method: "GET", path: "\(base)/comments", query: ["refresh": "1"]),
        HubAccountCall(method: "GET", path: "\(base)/comments", query: ["version": "prod::v1", "host": "app.example.test", "part": "Card", "page": "Home"]),
        HubAccountCall(method: "POST", path: "\(base)/apps/builds/v1.0/open", body: openBody),
        HubAccountCall(method: "POST", path: "\(base)/comments", body: createBody),
        HubAccountCall(method: "POST", path: "\(base)/comments/c1/reply", body: replyBody)
    ]
    let blocked = [
        HubAccountCall(method: "GET", path: "/api/projects/../nudge/apps"),
        HubAccountCall(method: "GET", path: "\(base)/apps", query: ["x": "1"]),
        HubAccountCall(method: "GET", path: "\(base)/apps/builds", query: ["refresh": "1"]),
        HubAccountCall(method: "GET", path: "\(base)/comments", query: ["host": "app.example.test"]),
        HubAccountCall(method: "GET", path: "\(base)/comments", query: ["refresh": "1", "version": "v1"]),
        HubAccountCall(method: "GET", path: "\(base)/comments", query: ["version": "v1", "token": "x"]),
        HubAccountCall(method: "GET", path: "\(base)/apps", body: openBody),
        HubAccountCall(method: "POST", path: "\(base)/apps/builds/v1.0/open", query: ["x": "1"], body: openBody),
        HubAccountCall(method: "POST", path: "\(base)/apps/builds/v1.0/open", body: Data(#"{"expectedRevision":"rev-1","extra":1}"#.utf8)),
        HubAccountCall(method: "POST", path: "\(base)/apps/builds/../open", body: openBody),
        HubAccountCall(method: "POST", path: "\(base)/comments", body: Data(#"{"body":"Hi"}"#.utf8)),
        HubAccountCall(method: "POST", path: "\(base)/comments/c1/reply", body: Data(#"{"body":"Hi"}"#.utf8)),
        HubAccountCall(method: "POST", path: "\(base)/comments/c1/resolve", body: replyBody),
        HubAccountCall(method: "POST", path: "\(base)/apps/prod/release", body: openBody)
    ]
    check(allowed.allSatisfy(HubAccountPolicy.allowed) && blocked.allSatisfy { !HubAccountPolicy.allowed($0) },
          "account: only exact scoped project preview apps, builds and comments requests reach the Hub")
}

func accountPolicyChecks() {
    protectedSessionChecks()
    projectPreviewChecks()
    let refused: [Any?] = [nil, "", "$(HARNESS_HUB_ORIGIN)", "http://hub.example.invalid", "https://hub.example.invalid/", "https://Hub.example.invalid",
        "https://hub.example.invalid/api", "https://ada@hub.example.invalid", "https://hub.example.invalid?x=1", "https://127.0.0.1:8787"]
    check(HubAccountPolicy.origin(hubOrigin.absoluteString) != nil && refused.allSatisfy { HubAccountPolicy.origin($0) == nil }, "account: only the exact https origin of another machine is the Hub")
    let unset = AccountBench(origin: nil)
    let disabled = (try? unset.status()?.get())?["configured"] as? Bool == false && unset.connect()?.refusal == .notConfigured
    check(disabled && unset.request("/api/projects")?.refusal == .notConfigured && unset.hub.seen.isEmpty && unset.opened.isEmpty, "account: a build without an origin is not configured, sends nothing and opens nothing")
    let asked = [("GET", "/api/projects"), ("GET", "\(hubProject)/snapshot"), ("GET", "\(hubProject)/artifact"), ("POST", "\(hubProject)/comments"), ("POST", "\(hubProject)/agent")]
    check(asked.allSatisfy { HubAccountPolicy.allowed(HubAccountCall(method: $0.0, path: $0.1)) }, "account: project reads, media, comments and agent calls may be asked")
    let design = "/api/hub-home/design"
    let attachmentId = String(repeating: "a", count: 64)
    check(HubAccountPolicy.allowed(HubAccountCall(method: "GET", path: design, query: ["id": attachmentId])), "account: the owner can ask for one published design attachment")
    let refusedDesign = [HubAccountCall(method: "POST", path: design, query: ["id": attachmentId]),
        HubAccountCall(method: "GET", path: design, query: ["id": attachmentId, "ref": "main"]), HubAccountCall(method: "GET", path: design, query: ["id": "../other"])]
    check(refusedDesign.allSatisfy { !HubAccountPolicy.allowed($0) }, "account: the attachment read refuses extra routes, refs and methods")
    prototypeImportChecks(attachmentId)
    let drafts = "/api/outgoing-drafts"
    let action = Data(#"{"action":"send","id":"77ecc6dd-7d69-4c9c-9981-2804ecc6f93c","revision":2}"#.utf8)
    let outgoing = [
        HubAccountCall(method: "GET", path: drafts),
        HubAccountCall(method: "POST", path: drafts, body: action)
    ]
    let blocked = [
        HubAccountCall(method: "GET", path: drafts + "/"),
        HubAccountCall(method: "GET", path: drafts, body: action),
        HubAccountCall(method: "POST", path: drafts, query: ["send": "1"], body: action),
        HubAccountCall(method: "POST", path: drafts),
        HubAccountCall(method: "POST", path: drafts, body: Data(count: 96 * 1024 + 1))
    ]
    check(outgoing.allSatisfy(HubAccountPolicy.allowed) && blocked.allSatisfy { !HubAccountPolicy.allowed($0) },
          "account: only exact owner draft reads and bounded revision actions reach the Hub")
    let denied = [("POST", "/api/auth/native/start"), ("GET", "/api/auth/status"), ("POST", "/api/auth/logout"), ("GET", "/api/github/status"), ("POST", "/api/projects"),
        ("DELETE", "\(hubProject)/members/x"), ("POST", "\(hubProject)/invitations"), ("POST", "\(hubProject)/snapshot"), ("GET", "\(hubProject)/../../auth/status"),
        ("GET", hubProject.uppercased() + "/snapshot"), ("GET", "https://other.example.invalid/api/projects"), ("GET", "/api/projects/"), ("GET", "\(hubProject)/snapshot?x=1")]
    check(denied.allSatisfy { !HubAccountPolicy.allowed(HubAccountCall(method: $0.0, path: $0.1)) }, "account: sign-in, sign-out, other routes, methods and addresses are refused")
    let odd = [HubAccountCall(method: "GET", path: "/api/projects", query: ["x-y": "1"]), HubAccountCall(method: "GET", path: "/api/projects", body: Data("{}".utf8)),
        HubAccountCall(method: "POST", path: "\(hubProject)/comments", body: Data(count: HubAccountLimits.bodyBytes + 1))]
    let typed: [AnyHashable: Any] = ["method": "GET", "path": "/api/projects", "query": ["page": 2]]
    check(odd.allSatisfy { !HubAccountPolicy.allowed($0) } && HubAccountCall(typed) == nil, "account: odd field names, a body on a read, an oversized body and fields that are no text are refused")
    let fielded = HubAccountCall(method: "GET", path: "\(hubProject)/source", query: ["path": "a+b&c=d/é", "commit": "c"])
    let request = HubAccountPolicy.request(hubOrigin, fielded, token: hubToken)
    let address = request?.url?.absoluteString ?? ""
    check(HubAccountPolicy.allowed(fielded) && address.hasSuffix("?commit=c&path=a%2Bb%26c%3Dd%2F%C3%A9"), "account: each field is escaped whole and none is read as another")
    check(request?.value(forHTTPHeaderField: "Authorization") == "Bearer \(hubToken)" && request?.url?.host == hubOrigin.host && !address.contains(hubToken), "account: the session goes in a header to the configured Hub, never in an address")
}

