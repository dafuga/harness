import Foundation

/// One synthetic broker: it accepts the old key until it holds a decision key, then only that key.
@MainActor
final class Broker {
    var enrolFailure: Error?
    var holdsDecisionKey = false
    var confirmed = false
    var used: [String] = []
    var enrolments = 0

    func decide() async throws {
        try await DecisionKeyRoute.perform(
            isConfirmed: { self.confirmed },
            confirm: { self.confirmed = true },
            enrol: {
                self.enrolments += 1
                if let failure = self.enrolFailure { throw failure }
                if self.holdsDecisionKey { throw BrokerError.http(409) }
                self.holdsDecisionKey = true
            },
            withDecisionKey: { try self.accept("face-id", self.holdsDecisionKey) },
            withSigningKey: { try self.accept("old", !self.holdsDecisionKey) }
        )
    }

    private func accept(_ key: String, _ allowed: Bool) throws {
        guard allowed else { throw BrokerError.http(401) }
        used.append(key)
    }
}

struct FaceIDCancelled: Error {}
var failures: [String] = []

@MainActor
func check(_ name: String, _ body: @MainActor () async throws -> Bool) async {
    do { if try await !body() { failures.append(name) } } catch { failures.append("\(name): \(error)") }
}

@MainActor
func fails(_ broker: Broker) async -> Bool {
    do { try await broker.decide(); return false } catch { return true }
}

await check("a broker without the enrol route keeps using the old key") {
    for missing in [BrokerError.http(400), .http(404), .routeProtected] {
        let broker = Broker()
        broker.enrolFailure = missing
        try await broker.decide()
        try await broker.decide()
        guard broker.used == ["old", "old"], !broker.confirmed else { return false }
    }
    return true
}
await check("a failed enrolment is retried and never strands the phone") {
    let broker = Broker()
    broker.enrolFailure = BrokerError.transport
    guard await fails(broker), broker.used.isEmpty, !broker.confirmed else { return false }
    broker.enrolFailure = nil
    try await broker.decide()
    return broker.used == ["face-id"] && broker.confirmed
}
await check("a route opened later upgrades the phone") {
    let broker = Broker()
    broker.enrolFailure = BrokerError.routeProtected
    try await broker.decide()
    broker.enrolFailure = nil
    try await broker.decide()
    return broker.used == ["old", "face-id"] && broker.confirmed
}
await check("a confirmed phone enrols once and never goes back to the old key") {
    let broker = Broker()
    try await broker.decide()
    try await broker.decide()
    guard broker.enrolments == 1, broker.used == ["face-id", "face-id"] else { return false }
    broker.holdsDecisionKey = false
    broker.enrolFailure = BrokerError.http(404)
    return await fails(broker) && broker.used.count == 2 && broker.confirmed
}
await check("a broker rolled back and upgraded again is enrolled again") {
    let broker = Broker()
    try await broker.decide()
    broker.holdsDecisionKey = false
    try await broker.decide()
    return broker.enrolments == 2 && broker.used == ["face-id", "face-id"]
}
await check("a failed confirmation write never loses a one-shot delivery") {
    for status in [409, 404] {
        let delivery = try await DecisionKeyRoute.perform(
            isConfirmed: { false }, confirm: { throw FaceIDCancelled() },
            enrol: { throw BrokerError.http(status) },
            withDecisionKey: { "claimed" },
            withSigningKey: { throw BrokerError.http(401) }
        )
        guard delivery == "claimed" else { return false }
    }
    return true
}
await check("an unavailable private request proves no key after a conflict or retry") {
    for status in [409, 404] {
        var confirmed = false
        let accepted = try await DecisionKeyRoute.perform(
            isConfirmed: { false }, confirm: { confirmed = true },
            enrol: { throw BrokerError.http(status) },
            withDecisionKey: { false },
            withSigningKey: { throw BrokerError.http(401) }
        )
        guard !accepted, !confirmed else { return false }
    }
    return true
}
await check("a conflicting key is not confirmed by a 409 alone") {
    let broker = Broker()
    broker.enrolFailure = BrokerError.http(409)
    return await fails(broker) && broker.used.isEmpty && !broker.confirmed
}
await check("a key the broker already holds is confirmed") {
    let broker = Broker()
    broker.holdsDecisionKey = true
    try await broker.decide()
    return broker.confirmed && broker.used == ["face-id"]
}
await check("a key pinned at pairing works at a broker without the enrol route") {
    let broker = Broker()
    broker.holdsDecisionKey = true
    broker.enrolFailure = BrokerError.http(404)
    try await broker.decide()
    return broker.confirmed && broker.used == ["face-id"]
}
await check("cancelling Face ID during enrolment never falls back to the old key") {
    let broker = Broker()
    broker.enrolFailure = FaceIDCancelled()
    return await fails(broker) && broker.used.isEmpty && !broker.confirmed
}

for queue in ["import", "add"] {
    for failEnrolment in [true, false] {
        await check("\(queue) can poll again after rejection then failed enrolment or challenge") {
            let attempts = VaultClaimAttempts()
            var calls = 0
            do {
                try await DecisionKeyRoute.perform(
                    isConfirmed: { true }, confirm: {},
                    enrol: { if failEnrolment { throw FaceIDCancelled() } },
                    withDecisionKey: {
                        try await attempts.claim(queue) {
                            calls += 1
                            if calls > 1 { throw FaceIDCancelled() }
                            _ = try attempts.signature(Data(), for: .init(id: queue, expiresAt: 100), sign: { $0 }, validate: {})
                            guard attempts.contains(queue) else { throw BrokerError.invalidDevice }
                            throw BrokerError.http(401)
                        }
                    },
                    withSigningKey: { throw BrokerError.invalidDevice }
                ) as Void
                return false
            } catch { return !attempts.contains(queue) && calls == (failEnrolment ? 1 : 2) }
        }
    }
}
await check("only certain non-delivery re-arms a signed claim") {
    let cases: [(Error, Bool)] = [(UnsentCancellation(), true), (BrokerError.routeProtected, true),
                                  (CancellationError(), false), (BrokerError.http(500), false)]
    for (failure, retry) in cases {
        var cleared = false
        do {
            try await DecisionKeyRoute.attempt(onRejected: { cleared = true }) { throw failure } as Void
        } catch { if cleared != retry { return false } }
    }
    return true
}

@MainActor
func timedClaim(retry: Bool) async throws -> Bool {
    let attempts = VaultClaimAttempts()
    let start = ContinuousClock.now
    let window = VaultReviewWindow(opened: start)
    var now = start.advanced(by: .seconds(44))
    var signatures = 0
    do {
        let result: String = try await DecisionKeyRoute.perform(
            isConfirmed: { true }, confirm: {},
            enrol: { now = start.advanced(by: .seconds(46)) },
            withDecisionKey: {
                try await attempts.claim("add") {
                    _ = try attempts.signature(Data(), for: .init(id: "add", expiresAt: 300), sign: { signatures += 1; return $0 }) {
                        guard window.current(at: now) else { throw VaultAddError.reviewExpired }
                    }
                    if retry { throw BrokerError.http(401) }
                    now = start.advanced(by: .seconds(46))
                    return "delivered"
                }
            },
            withSigningKey: { throw BrokerError.invalidDevice }
        )
        return !retry && !window.current(at: now) && signatures == 1 && attempts.contains("add") && result == "delivered"
    } catch VaultAddError.reviewExpired {
        return retry && signatures == 1 && !attempts.contains("add")
    }
}

await check("late re-enrollment cannot authorize a retry") { try await timedClaim(retry: true) }
await check("the deadline does not discard an authorized response") { try await timedClaim(retry: false) }

if !failures.isEmpty {
    FileHandle.standardError.write(Data((failures.joined(separator: "\n") + "\n").utf8))
    exit(1)
}
