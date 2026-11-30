import Foundation

// The Lists route of the Hub account, checked on the real `HubAccountPolicy` and
// `HubAccountSession`. `AccountBench` and `hubToken` are the ones of HubAccountChecks.swift.

private let listsPath = "/api/hub-lists"
/// The largest body the Hub reads for a list change.
private let listsBytes = 256 * 1024

/// Lists are a plain GET and a bounded POST: no query, no alias and no other method is admitted.
func listsPolicyChecks() {
    let change = Data(#"{"action":"clear-done","listId":"groceries","expectedRevision":2}"#.utf8)
    let asked = [HubAccountCall(method: "GET", path: listsPath),
        HubAccountCall(method: "POST", path: listsPath, body: change),
        HubAccountCall(method: "POST", path: listsPath, body: Data(count: listsBytes))]
    check(asked.allSatisfy(HubAccountPolicy.allowed), "account: the owner's lists may be read, and changed up to the Hub's body limit")
    let refused = [HubAccountCall(method: "GET", path: listsPath, query: ["x": "1"]),
        HubAccountCall(method: "GET", path: listsPath, body: change),
        HubAccountCall(method: "POST", path: listsPath, query: ["x": "1"], body: change),
        HubAccountCall(method: "POST", path: listsPath), HubAccountCall(method: "POST", path: listsPath, body: Data()),
        HubAccountCall(method: "POST", path: listsPath, body: Data(count: listsBytes + 1)),
        HubAccountCall(method: "PUT", path: listsPath, body: change), HubAccountCall(method: "DELETE", path: listsPath),
        HubAccountCall(method: "GET", path: listsPath + "/"), HubAccountCall(method: "GET", path: listsPath + "/groceries"),
        HubAccountCall(method: "GET", path: listsPath + "?x=1"), HubAccountCall(method: "GET", path: "/api//hub-lists"),
        HubAccountCall(method: "GET", path: "/API/HUB-LISTS"), HubAccountCall(method: "GET", path: listsPath + "%2F")]
    check(refused.allSatisfy { !HubAccountPolicy.allowed($0) }, "account: lists refuse queries, a body on a read, empty or oversized changes, other methods and aliases")
}

/// A list read is signed with the kept session, and after Disconnect it is not sent again.
func listsRequestChecks() {
    let bench = AccountBench()
    bench.signIn()
    bench.hub.routes["GET \(listsPath)"] = { _ in HubAccountReply(status: 200, contentType: "application/json", data: Data("{}".utf8)) }
    let read = (try? bench.request(listsPath)?.get())?.object ?? [:]
    check(read["data"] as? String == "e30=" && bench.hub.bearer(listsPath) == "Bearer \(hubToken)" && !String(describing: read).contains(hubToken), "account: a list read is signed with the kept session and answered without it")
    _ = bench.disconnect()
    check(bench.request(listsPath)?.refusal == .signedOut && bench.hub.asked(listsPath).count == 1, "account: after Disconnect the lists are not asked again")
}
