import Foundation

/// What the page may ask, and what answers it. Only what the computer attached is asked at all.
/// A read the computer cannot answer now is answered from the copy the phone kept, with the
/// time it was saved. A change is never kept and never answered from a copy: while the computer
/// is away it is refused as offline. A change names the epoch of the attach it was asked under,
/// so that a computer that restarted meanwhile refuses it instead of running it a second time.
extension RemoteSession {
    typealias HomeOwnerCheck = (String, @escaping (Bool) -> Void) -> Void

    func request(method: String, input: [String: Any], owner: HomeOwnerCheck? = nil, done: @escaping Reply) {
        queue.async {
            if method == "homeChat", input["kind"] as? String == "answer" {
                self.reviewHomeAnswer(input, owner: owner, done: done)
            } else {
                self.forward(method, input, done)
            }
        }
    }

    private func forward(_ method: String, _ input: [String: Any], _ done: @escaping Reply) {
        guard method != Self.trackerMethod, method != Self.trackerWriteMethod, RemoteMethods.allowed(method),
            record?.methods?.contains(method) == true else { return done(.failure(.denied)) }
        guard state == "online", let link = link else { return done(kept(method, input)) }
        let asked = scope
        var sent = input
        if method == PersonalTasks.method {
            guard matchesAccount(record?.accountSubject) else { return done(.failure(.denied)) }
            guard let epoch = record?.epoch, !epoch.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                let command = PersonalTasks.command(input) else { return done(.failure(.invalid)) }
            sent = command
        }
        if RemoteMethods.changes.contains(method) { sent["epoch"] = record?.epoch }
        let answered: RemoteRequests.Done = { [weak self] result in
            if method == PersonalTasks.method {
                return done(result.flatMap { value in
                    guard let session = self, session.scope == asked,
                        session.matchesAccount(session.record?.accountSubject) else { return .failure(.superseded) }
                    return PersonalTasks.reply(value)
                })
            }
            if method != "homeSnapshot", case .success(let value) = result {
                self?.store(asked, method, input, value)
            }
            done(result.map { RemoteAnswer(value: $0, cachedAt: nil) })
        }
        switch requests.add(method: method, input: sent, done: answered) {
        case .failure(let failure): done(.failure(failure))
        case .success(let message): if !link.send(message) { lose(nil) }
        }
    }

    /// Read the risk from the paired Mac. The page cannot choose whether to authenticate.
    private func reviewHomeAnswer(_ input: [String: Any], owner: HomeOwnerCheck?, done: @escaping Reply) {
        guard record?.methods?.contains("homeChat") == true else { return done(.failure(.denied)) }
        guard let link = link, let epoch = record?.epoch, let scope = scope else { return done(.failure(.offline)) }
        let current = { self.link === link && self.record?.epoch == epoch && self.scope == scope }
        forward("homeSnapshot", [:]) { result in
            guard current(), let ask = Self.homeAsk(result, input) else { return done(.failure(.superseded)) }
            guard let risk = ask["confirm"] else {
                guard input["confirmed"] == nil else { return done(.failure(.superseded)) }
                return self.forward("homeChat", input, done)
            }
            guard let kind = risk as? String, ["deploy", "money", "secret"].contains(kind),
                let confirmed = input["confirmed"] as? NSNumber, CFGetTypeID(confirmed) == CFBooleanGetTypeID(),
                confirmed.boolValue, let owner = owner else { return done(.failure(.denied)) }
            let once = HomeOwnerDecision()
            owner(kind) { allowed in
                self.queue.async {
                    guard once.take() else { return }
                    guard allowed, current() else { return done(.failure(.denied)) }
                    self.forward("homeSnapshot", [:]) { fresh in
                        guard current(), let latest = Self.homeAsk(fresh, input), (ask as NSDictionary).isEqual(to: latest)
                        else { return done(.failure(.superseded)) }
                        self.forward("homeChat", input, done)
                    }
                }
            }
        }
    }

    private static func homeAsk(_ result: Result<RemoteAnswer, RemoteFailure>, _ input: [String: Any]) -> [String: Any]? {
        guard case .success(let reply) = result, let home = reply.value as? [String: Any],
            let asks = home["openAsks"] as? [[String: Any]] else { return nil }
        return asks.first { ask in
            ["itemId", "agentId", "question"].allSatisfy { key in
                guard let value = input[key] as? String else { return false }
                return ask[key] as? String == value
            }
        }
    }

    private func kept(_ method: String, _ input: [String: Any]) -> Result<RemoteAnswer, RemoteFailure> {
        guard method != "homeSnapshot", RemoteMethods.reads.contains(method), let scope = scope,
            let answer = cache.read(scope: scope, method: method, input: input)
        else { return .failure(.offline) }
        return .success(answer)
    }

    /// An answer is kept only under the authority it was asked under, and only while that one
    /// still holds: one that arrives after a revocation or a changed grant is not kept.
    private func store(_ asked: String?, _ method: String, _ input: [String: Any], _ value: Any) {
        guard let asked = asked, asked == scope else { return }
        cache.save(scope: asked, method: method, input: input, value: value)
    }
}

/// Consumed on the session queue. A repeated callback cannot send a second answer.
private final class HomeOwnerDecision {
    private var pending = true
    func take() -> Bool {
        defer { pending = false }
        return pending
    }
}

/// The personal board travels only over the current attachment. No routing fields
/// or host metadata are part of the page contract in either direction.
private enum PersonalTasks {
    static let method = "personalTasks"

    private static func versionOne(_ value: Any?) -> Bool {
        guard let number = value as? NSNumber else { return false }
        return CFGetTypeID(number) != CFBooleanGetTypeID() && number == 1
    }

    private static func uuid(_ value: Any?) -> Bool {
        guard let text = value as? String, text.utf8.count == 36 else { return false }
        return UUID(uuidString: text) != nil
    }

    private static func title(_ value: Any?) -> String? {
        guard let text = value as? String, text.rangeOfCharacter(from: .newlines) == nil else { return nil }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines.union(CharacterSet(charactersIn: "\u{feff}")))
        return (1...300).contains(trimmed.utf16.count) ? trimmed : nil
    }

    static func command(_ input: [String: Any]) -> [String: Any]? {
        guard versionOne(input["version"]), let action = input["action"] as? String else { return nil }
        if action == "list" { return input.count == 2 ? input : nil }
        guard uuid(input["id"]) else { return nil }
        if action == "complete" || action == "reopen" { return input.count == 3 ? input : nil }
        guard action == "create", input.count == 4, let text = title(input["title"]) else { return nil }
        var result = input
        result["title"] = text
        return result
    }

    static func reply(_ value: Any) -> Result<RemoteAnswer, RemoteFailure> {
        guard let object = value as? [String: Any], versionOne(object["version"]),
            let status = object["status"] as? String else { return .failure(.invalid) }
        if status == "ready" {
            guard object.count == 3, let rows = object["tasks"] as? [[String: Any]],
                rows.allSatisfy(validTask) else { return .failure(.invalid) }
        } else if object.count != 2 || !["refused", "unavailable"].contains(status) {
            return .failure(.invalid)
        }
        return .success(RemoteAnswer(value: value, cachedAt: nil))
    }

    private static func validTask(_ row: [String: Any]) -> Bool {
        guard row.count == 4, uuid(row["id"]), let text = row["title"] as? String, title(text) == text,
            let done = row["done"] as? NSNumber, CFGetTypeID(done) == CFBooleanGetTypeID(),
            let time = row["createdAt"] as? String else { return false }
        let formatter = ISO8601DateFormatter()
        if time.contains(".") { formatter.formatOptions.insert(.withFractionalSeconds) }
        guard let date = formatter.date(from: time) else { return false }
        return formatter.string(from: date) == time
    }
}
