import Foundation

/// Only these four fields may cross the native Vault bridge; `count` is omitted unless verified and fresh.
public struct VaultPendingCountResult: Equatable, Sendable {
    public let count: Int?
    public let paired: Bool
    public let verified: Bool
    public let stale: Bool

    public static let unpaired = Self(count: nil, paired: false, verified: false, stale: false)

    public static func incomplete(paired: Bool) -> Self {
        Self(count: nil, paired: paired, verified: false, stale: true)
    }

    public static func verified(_ count: Int) -> Self {
        guard count >= 0 else { return .incomplete(paired: true) }
        return Self(count: count, paired: true, verified: true, stale: false)
    }

    public func dictionary() -> [String: Any] {
        var result: [String: Any] = [
            "paired": paired,
            "verified": verified,
            "stale": stale
        ]
        if let count, paired, verified, !stale, count >= 0 {
            result["count"] = count
        }
        return result
    }
}

public struct VaultPairedEntry: Equatable, Sendable {
    public let machineID: String
    public let origin: String
    public let deviceID: String
    public let isApprover: Bool

    public init(machineID: String, origin: String, deviceID: String, isApprover: Bool) {
        self.machineID = machineID
        self.origin = origin
        self.deviceID = deviceID
        self.isApprover = isApprover
    }
}

public struct VaultPendingTarget: Equatable, Sendable {
    public let origin: String
    public let deviceID: String
    public let isBrowserBroker: Bool

    public init(origin: String, deviceID: String, isBrowserBroker: Bool = false) {
        self.origin = origin
        self.deviceID = deviceID
        self.isBrowserBroker = isBrowserBroker
    }
}

@available(iOS 17.0, macOS 13.0, *)
public protocol VaultPendingSource: Sendable {
    func pending(for target: VaultPendingTarget) async throws -> BrokerClient.Pending
    func pendingImports(for target: VaultPendingTarget) async throws -> BrokerClient.PendingImports
    func privateBrowserOffer(for target: VaultPendingTarget) async throws -> PrivateBrowserOffer?
}

@available(iOS 17.0, macOS 13.0, *)
public enum VaultPendingCountProjection {
    public static func approverTargets(
        from entries: [VaultPairedEntry],
        browserOrigins: Set<String>
    ) throws -> [VaultPendingTarget] {
        var seenMachines: Set<String> = []
        var seenEndpoints: Set<String> = []
        var targets: [VaultPendingTarget] = []
        for entry in entries {
            let endpoint = try validatedEndpoint(for: entry)
            guard !seenMachines.contains(entry.machineID),
                  !seenEndpoints.contains(endpoint) else { continue }
            seenMachines.insert(entry.machineID)
            seenEndpoints.insert(endpoint)
            guard entry.isApprover else { continue }
            targets.append(VaultPendingTarget(
                origin: entry.origin,
                deviceID: entry.deviceID,
                isBrowserBroker: browserOrigins.contains(entry.origin)
            ))
        }
        return targets
    }

    public static func aggregate(
        targets: [VaultPendingTarget],
        receipts: [StoredImportReceipt],
        source: any VaultPendingSource,
        nowMs: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1_000) }
    ) async -> VaultPendingCountResult {
        guard !targets.isEmpty else { return .unpaired }
        let context = Context(receipts: receipts, source: source, nowMs: nowMs)
        var seen: Set<String> = []
        for target in targets {
            guard !Task.isCancelled else { return .incomplete(paired: true) }
            guard await collect(target, context: context, seen: &seen) else {
                return .incomplete(paired: true)
            }
        }
        return .verified(seen.count)
    }

    private struct Context: Sendable {
        let receipts: [StoredImportReceipt]
        let source: any VaultPendingSource
        let nowMs: @Sendable () -> Int64
    }
}

@available(iOS 17.0, macOS 13.0, *)
extension VaultPendingCountProjection {
    private static func validatedEndpoint(for entry: VaultPairedEntry) throws -> String {
        let url = try BrokerProtocol.origin(entry.origin)
        guard BrokerProtocol.validDeviceID(entry.deviceID), let host = url.host else {
            throw BrokerError.invalidDevice
        }
        let normalized = host.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "."))
        return "\(normalized):\(url.port ?? 443)"
    }

    private static func collect(
        _ target: VaultPendingTarget,
        context: Context,
        seen: inout Set<String>
    ) async -> Bool {
        let scoped = context.receipts.filter {
            $0.matches(origin: target.origin, deviceID: target.deviceID)
        }
        guard await collectPrimary(target, scoped: scoped, source: context.source, seen: &seen) else {
            return false
        }
        guard await collectImports(target, scoped: scoped, source: context.source, seen: &seen) else {
            return false
        }
        return await collectPrivateOffer(target, context: context, seen: &seen)
    }

    private static func collectPrimary(
        _ target: VaultPendingTarget,
        scoped: [StoredImportReceipt],
        source: any VaultPendingSource,
        seen: inout Set<String>
    ) async -> Bool {
        let savedAdds = Set(scoped.filter(\.isVaultAdd).map(\.completion.importId))
        do {
            let pending = try await source.pending(for: target)
            let clock = try BrokerClock(serverTime: pending.serverTime)
            guard clock.isSynchronized else { return false }
            for request in pending.requests where clock.remaining(request) > 0 {
                guard (try? request.verifiedSessionKey()) != nil else { continue }
                seen.insert("release:\(request.id)")
            }
            for add in pending.adds ?? []
                where clock.remaining(add.expiresAt, maximumLifetime: VaultAddSummary.maximumLifetime) > 0 {
                guard !savedAdds.contains(add.id),
                      (try? add.validate(for: target.deviceID)) != nil else { continue }
                seen.insert("vault-add:\(add.id)")
            }
            return true
        } catch {
            return false
        }
    }

    private static func collectImports(
        _ target: VaultPendingTarget,
        scoped: [StoredImportReceipt],
        source: any VaultPendingSource,
        seen: inout Set<String>
    ) async -> Bool {
        let savedImports = Set(scoped.filter { !$0.isVaultAdd }.map(\.completion.importId))
        do {
            let pending = try await source.pendingImports(for: target)
            let clock = try BrokerClock(serverTime: pending.serverTime)
            guard clock.isSynchronized else { return false }
            for item in pending.imports
                where clock.remaining(item.expiresAt) > 0 && !savedImports.contains(item.importId) {
                let reviewed = try item.review(for: target.deviceID)
                seen.insert("import:\(reviewed.id)")
            }
            return true
        } catch BrokerError.http(404) {
            return true
        } catch {
            return false
        }
    }

    private static func collectPrivateOffer(
        _ target: VaultPendingTarget,
        context: Context,
        seen: inout Set<String>
    ) async -> Bool {
        do {
            guard let offer = try await context.source.privateBrowserOffer(for: target) else { return true }
            _ = try offer.recipient(now: context.nowMs())
            seen.insert("private-browser:\(offer.requestId)")
            return true
        } catch BrokerError.expired {
            return true
        } catch BrokerError.http(404) where !target.isBrowserBroker {
            return true
        } catch {
            return false
        }
    }
}
