import Foundation

func trackerWriteSessionChecks() {
    let root = temporary("tracker-write-session")
    defer { try? FileManager.default.removeItem(at: root) }
    let pull = "trackerReplicaPull", push = "trackerReplicaPush"
    let methods = Bench.methods + [pull, push]
    let bench = Bench(trackerRoot: root)
    bench.start()
    bench.attach(Bench.Answer(methods: methods))
    let stamp = "2026-11-23T12:00:00Z"
    let revision = String(repeating: "a", count: 64)
    let row: [String: Any] = [
        "id": "fixture001", "title": "A staged question", "project": "Harness", "status": "open",
        "notes": [], "runs": [], "attentionRevision": revision,
        "flag": ["state": "open", "at": stamp, "question": "Which fixture?"]
    ]
    bench.answer(bench.link, pull, value: [
        "kind": "snapshot", "snapshotId": "stage", "hubTime": stamp, "partial": true,
        "rows": [row], "cursor": "seq-1", "continuation": NSNull(), "requestContinuation": NSNull()
    ])
    let raw = bench.ask(push)
    check(raw.failure?.code == "method-denied", "tracker write: the generic bridge refuses raw pushes")
    var review: TrackerReplicaConfirmation?
    bench.session.prepareTrackerWrite("answer", input: ["id": "fixture001", "text": "The isolated fixture", "revision": revision]) {
        review = try? $0.get()
    }
    bench.settle()
    check(review?.question == "Which fixture?" && bench.link.asked(push).isEmpty,
          "tracker write: the exact question is shown before sending anything")
    guard let review = review else { return }
    bench.session.confirmTrackerWrite(review) { _ in }
    bench.settle()
    let initial = bench.link.asked(push).last?["input"] as? [String: Any]
    check(initial?["intentId"] as? String == review.intent.intentId && initial?["revision"] as? String == revision,
          "tracker write: confirmation sends the durable intent under its reviewed revision")
    var stale: TrackerReplicaWriteError?
    bench.session.prepareTrackerWrite("answer", input: ["id": "fixture001", "text": "Late", "revision": "stale"]) {
        if case .failure(let error) = $0 { stale = error }
    }
    bench.settle()
    check(stale == .staleReview, "tracker write: a changed flag needs a fresh review before an answer")
    let saved = bench.vault.record
    bench.close(bench.link, .lost)
    let restarted = Bench(record: saved, trackerRoot: root)
    restarted.start()
    restarted.attach(Bench.Answer(epoch: "epoch-2", methods: methods))
    let retry = restarted.link.asked(push).last?["input"] as? [String: Any]
    check(retry?["intentId"] as? String == review.intent.intentId && retry?["epoch"] as? String == "epoch-2",
          "tracker write: an interrupted write replays after relaunch with its original identity")
    restarted.answer(restarted.link, push, value: ["intentId": review.intent.intentId, "status": "accepted"])
    trackerAcceptedReceiptCheck(restarted)
    restarted.disconnect()
}

private func trackerAcceptedReceiptCheck(_ restarted: Bench) {
    var pending: [[String: String]]?
    restarted.session.trackerTool("tracker_write_status", input: [:]) {
        pending = ($0["data"] as? [String: Any])?["writes"] as? [[String: String]]
    }
    restarted.settle()
    check(pending?.count == 1 && pending?.first?["status"] == "accepted",
          "tracker write: the accepted receipt is kept as acknowledged, not pending")
}

func trackerOptionChecks() {
    let root = temporary("tracker-write-options")
    defer { try? FileManager.default.removeItem(at: root) }
    let pull = "trackerReplicaPull", push = "trackerReplicaPush"
    let bench = Bench(trackerRoot: root)
    bench.start()
    bench.attach(Bench.Answer(methods: Bench.methods + [pull, push]))
    let stamp = "2026-11-25T12:00:00Z"
    let revision = String(repeating: "b", count: 64)
    let flag: [String: Any] = [
        "state": "open", "at": stamp, "question": "Deploy now?", "confirm": "deploy",
        "options": [
            ["label": "Deploy", "effect": "Ship to production"],
            ["label": "Hold", "effect": "Wait a day", "recommended": true]
        ]
    ]
    bench.answer(bench.link, pull, value: [
        "kind": "snapshot", "snapshotId": "stage", "hubTime": stamp, "partial": true,
        "rows": [["id": "fixture001", "title": "Release gate", "project": "Harness", "status": "open",
                  "notes": [], "runs": [], "attentionRevision": revision, "flag": flag]],
        "cursor": "seq-1", "continuation": NSNull(), "requestContinuation": NSNull()
    ])
    verifyTrackerOptions(bench, revision, push)
}

private func verifyTrackerOptions(_ bench: Bench, _ revision: String, _ push: String) {
    var shown: [String: Any]?
    bench.session.trackerTool("tracker_show", input: ["id": "fixture001"]) { shown = $0["data"] as? [String: Any] }
    bench.settle()
    let options = (shown?["flag"] as? [String: Any])?["options"] as? [[String: Any]]
    check(options?.count == 2 && options?.last?["recommended"] as? Bool == true,
          "tracker options: the phone copy keeps the ask's options and the recommendation")
    var review: TrackerReplicaConfirmation?
    var refused: [TrackerReplicaWriteError] = []
    func prepare(_ input: [String: Any]) {
        bench.session.prepareTrackerWrite("answer", input: input) {
            switch $0 {
            case .success(let value): review = value
            case .failure(let error): refused.append(error)
            }
        }
        bench.settle()
    }
    let base: [String: Any] = ["id": "fixture001", "text": "Hold", "revision": revision]
    prepare(base.merging(["option": 3]) { $1 })
    prepare(base.merging(["option": true]) { $1 })
    check(refused == [.invalidInput, .invalidInput], "tracker options: a number outside the shown options is refused")
    prepare(base.merging(["option": 2]) { $1 })
    check(review?.intent.option == 2 && review?.intent.text == "Hold" && review?.intent.confirmed == true
            && review?.confirm == "deploy",
          "tracker options: a tap names its option, label and confirm kind for the native check")
    let tapped = review
    prepare(base.merging(["text": "Friday"]) { $1 })
    check(review?.intent.option == nil && review?.intent.text == "Friday" && review?.intent.confirmed == true
            && review?.confirm == "deploy",
          "tracker options: a written answer is confirmed the same way and asks for the same native check")
    guard let review = tapped else { return }
    bench.session.confirmTrackerWrite(review) { _ in }
    bench.settle()
    let sent = bench.link.asked(push).last?["input"] as? [String: Any]
    check(sent?["option"] as? Int == 2 && sent?["confirmed"] as? Bool == true && sent?["revision"] as? String == revision,
          "tracker options: the queued intent sends the option number under the reviewed revision")
    bench.disconnect()
}

/// Home and the dock use the generic bridge, bypassing the replica outbox.
func homeOwnerChecks() {
    for kind in ["deploy", "money", "secret"] {
        let bench = Bench()
        bench.start()
        bench.attach(Bench.Answer(methods: Bench.methods + ["homeSnapshot", "homeChat"]))
        let link = bench.link
        var ask = ["itemId": "fixture", "agentId": "team", "question": "Proceed?", "since": "v1", "confirm": kind]
        var input: [String: Any] = ["kind": "answer", "itemId": "fixture", "agentId": "team",
                                    "question": "Proceed?", "id": "test", "text": "Wait"]
        var approve: ((Bool) -> Void)?
        func submit() -> Reply {
            let result = Reply()
            bench.session.request(method: "homeChat", input: input, owner: { reason, reply in
                check(reason == kind, "Home uses the Mac's risk kind")
                approve = reply
            }) { result.result = $0 }
            bench.settle()
            bench.answer(link, "homeSnapshot", value: ["openAsks": [ask]])
            return result
        }
        let missing = submit()
        check(missing.failure != nil && approve == nil, "Home refuses missing confirmation for " + kind)
        input["confirmed"] = true
        let cancelled = submit()
        approve?(false)
        approve?(true)
        bench.settle()
        check(cancelled.failure != nil && link.asked("homeChat").isEmpty, "cancelled Home decision remains cancelled")
        let replaced = submit()
        approve?(true)
        bench.settle()
        ask["since"] = "v2"
        bench.answer(link, "homeSnapshot", value: ["openAsks": [ask]])
        check(replaced.failure != nil && link.asked("homeChat").isEmpty, "Home refuses a reflag during approval")
        let accepted = submit()
        approve?(true)
        approve?(true)
        bench.settle()
        bench.answer(link, "homeSnapshot", value: ["openAsks": [ask]])
        let sent = link.asked("homeChat")
        let body = sent.first?["input"] as? [String: Any]
        check(sent.count == 1 && body?["confirmed"] as? Bool == true && body?["text"] as? String == "Wait",
              "one owner approval sends exactly one " + kind + " answer")
        bench.answer(link, "homeChat", value: ["status": "sent"])
        check(accepted.answer != nil, "Home receives the Mac receipt")
        let stale = submit()
        bench.close(link, .lost)
        approve?(true)
        bench.settle()
        check(stale.failure != nil && link.asked("homeChat").count == 1, "a lost connection invalidates approval")
    }
}
