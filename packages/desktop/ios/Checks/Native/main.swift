import Foundation

// Native checks of the Harness phone plugins. They run the real Swift of the app on this Mac,
// without a simulator, a relay, a Hub or a keychain: scripts/check-ios-native.ts compiles every
// file of ios/App/App/Remote and ios/App/App/Account except the Capacitor plugins together with
// this folder, once as Debug and once as Release. Nothing here is proof of a connection to a
// real computer or a real Hub.

#if DEBUG
let flavor = "Debug"
#else
let flavor = "Release"
#endif

func policyChecks() {
    check(RemotePolicy.origin("https://relay.example.invalid") != nil, "an https origin of another machine is a relay")
    let refused = [
        "http://relay.example.invalid", "https://relay.example.invalid/", "https://relay.example.invalid/x",
        "https://user@relay.example.invalid", "https://localhost", "https://127.0.0.1:8787", "wss://relay.example.invalid", ""
    ]
    check(refused.allSatisfy { RemotePolicy.origin($0) == nil }, "plain http, a path, user information and this device are refused")
    let local = ["http://127.0.0.1:8787", "http://localhost:8787"]
    #if DEBUG
    RemoteDebug.loopback = false
    check(local.allSatisfy { RemotePolicy.origin($0) == nil }, "Debug without the opt-in refuses a local relay")
    RemoteDebug.loopback = true
    check(local.allSatisfy { RemotePolicy.origin($0) != nil }, "Debug with the opt-in accepts plain http on this machine only")
    check(RemotePolicy.origin("http://relay.example.invalid") == nil, "the opt-in never accepts plain http of another machine")
    RemoteDebug.loopback = false
    #else
    check(local.allSatisfy { RemotePolicy.origin($0) == nil }, "Release refuses a local relay; the opt-in does not exist in it")
    #endif
    let socket = RemotePolicy.origin("https://relay.example.invalid").flatMap { RemotePolicy.socket($0, hostId: "abc") }
    check(socket?.absoluteString == "wss://relay.example.invalid/v1/hosts/abc/connect", "the socket address holds no credential")
}

print("Harness native checks (\(flavor))")
policyChecks()
attachChecks()
lockChecks()
personalTaskChecks()
staleChecks()
revocationChecks()
homeWorkChecks()
homeOwnerChecks()
privateBrowserViewerChecks()
mutationChecks()
requestChecks()
savedCopyChecks()
mediaChecks()
authorityChecks()
denialChecks()
budgetChecks()
trackerReplicaChecks()
trackerCursorAndBackgroundChecks()
trackerReplicaBudgetChecks()
trackerWriteOutboxChecks()
trackerReminderStoreChecks()
trackerLifecycleWriteChecks()
trackerWriteSessionChecks()
trackerDoorbellChecks()
trackerLiveChecks()
trackerOptionChecks()
epochChecks()
refusalChecks()
decisionAlertChecks()
evidenceOfferChecks()
evidenceCopyChecks()
artifactCopyChecks()
evidenceAuthorityChecks()
artifactIntegrityChecks()
artifactKindChecks()
artifactFileChecks()
artifactSizeChecks()
httpRedirectChecks()
socketChecks()
accountPolicyChecks()
projectPreviewHardeningChecks()
overviewPolicyChecks()
accountSignInChecks()
accountGoogleChecks()
accountComputerChecks()
accountBindingChecks()
accountRequestChecks()
overviewRequestChecks()
accountReuseChecks()
accountHttpChecks()
print("\(flavor): \(passes) passed, \(failures) failed.")
exit(failures == 0 ? 0 : 1)

func personalTaskChecks() {
    let bench = Bench(), method = "personalTasks", id = UUID().uuidString.lowercased()
    let list: [String: Any] = ["version": 1, "action": "list"]
    bench.online()
    check(bench.ask(method, list).failure != nil && bench.link.asked(method).isEmpty, "personal tasks require explicit approval")
    bench.close(bench.link, .lost)
    bench.reconnect()
    bench.attach(.init(methods: [method]))
    let create: [String: Any] = ["version": 1, "action": "create", "id": id, "title": "Fixture"]
    let invalid: [[String: Any]] = [
        ["version": true], ["projectId": "local-1"], ["epoch": "other"], ["id": "bad"],
        ["title": " "], ["title": "two\nlines"], ["title": String(repeating: "x", count: 301)], ["action": "delete"]
    ]
    for patch in invalid {
        let input = create.merging(patch) { _, new in new }
        check(bench.ask(method, input).failure != nil, "invalid personal input refused")
    }
    check(bench.link.asked(method).isEmpty, "invalid personal inputs never leave the phone")
    let task: [String: Any] = ["id": id, "title": "Fixture", "createdAt": "2026-12-20T08:00:00.000Z", "done": false]
    let ready: [String: Any] = ["version": 1, "status": "ready", "tasks": [task]]
    for input in [list, create, ["version": 1, "action": "complete", "id": id], ["version": 1, "action": "reopen", "id": id]] {
        let count = bench.link.sent.count
        let reply = bench.ask(method, input)
        var expected = input
        expected["epoch"] = "epoch-1"
        let sent = bench.link.asked(method).last?["input"] as? NSDictionary
        check(bench.link.sent.count == count + 1 && sent?.isEqual(to: expected) == true, "one projectless personal request with current epoch")
        bench.answer(bench.link, method, value: ready)
        check((reply.answer?.value as? NSDictionary)?.isEqual(to: ready) == true && reply.answer?.cachedAt == nil, "strict personal reply delivered directly")
    }
    personalReplyChecks(bench, method, list, task)
    let pending = bench.ask(method, list)
    bench.close(bench.link, .lost)
    check(pending.failure != nil && bench.ask(method, list).failure != nil && entries(bench.root) == 0, "personal list has no offline fallback")
    bench.reconnect()
    bench.attach(.init(epoch: "", methods: [method]))
    check(bench.ask(method, list).failure != nil && bench.link.asked(method).isEmpty, "no personal replay or request without epoch")
}

func personalReplyChecks(_ bench: Bench, _ method: String, _ list: [String: Any], _ task: [String: Any]) {
    for status in ["refused", "unavailable"] {
        let reply = bench.ask(method, list)
        let value: [String: Any] = ["version": 1, "status": status]
        bench.answer(bench.link, method, value: value)
        check((reply.answer?.value as? NSDictionary)?.isEqual(to: value) == true, "personal status passes through")
    }
    for patch: [String: Any] in [["done": 1], ["createdAt": "yesterday"], ["projectId": "shared"], ["title": " padded "]] {
        let reply = bench.ask(method, list)
        let row = task.merging(patch) { _, new in new }
        bench.answer(bench.link, method, value: ["version": 1, "status": "ready", "tasks": [row]])
        check(reply.failure != nil, "malformed personal reply rejected")
    }
}
