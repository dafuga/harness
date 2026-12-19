import SwiftUI
import LocalAuthentication
import CryptoKit

@available(iOS 17.0, *)
struct CloudGrantSection: View {
    let model: VaultModel
    let connections: [BrokerConnection]
    @Environment(\.scenePhase) private var phase
    @State private var rows: [CloudGrant] = []
    @State private var broker: BrokerConnection?
    @State private var failed = false
    @State private var generation = 0

    private var now: Int64 { Int64(Date.now.timeIntervalSince1970 * 1000) }

    private struct PollScope: Equatable {
        let phase: ScenePhase
        let devices: [BrokerConnection.ID]
    }

    var body: some View {
        Section {
            if failed {
                Text("Cloud requests unavailable. Retrying…").foregroundStyle(.secondary)
            }
            if !failed && rows.isEmpty {
                Text(broker == nil ? "Checking…" : "No cloud requests").foregroundStyle(.secondary)
            }
            if let broker, model.isCurrent(broker) {
                ForEach(rows.filter { $0.live(now) }) { row in
                    review(row, at: broker)
                }
            }
        } header: {
            Text("Cloud computer")
                .task(id: PollScope(phase: phase, devices: connections.map(\.id))) {
                    guard phase == .active else { return }
                    await poll()
                }
        }
    }

    private func poll() async {
        while !Task.isCancelled {
            #if targetEnvironment(simulator)
            ProtectedLive.cloudStep(model.workInProgress ? "busy" : "poll")
            #endif
            if !model.workInProgress { await refresh() }
            try? await Task.sleep(for: .seconds(5))
        }
    }

    private func review(_ row: CloudGrant, at connection: BrokerConnection) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if model.fixtureSign != nil { Text("MOCK").bold() }
            Text("Claude Cloud · Tracker access").font(.headline)
            if row.status == .pending {
                Text("Approve only if your computer shows this code.")
            } else {
                Text("Approved")
            }
            Text(row.code).font(.title2.monospacedDigit())
            let expiry = Date(timeIntervalSince1970: Double(row.expiresAt) / 1000)
            Text("Access until \(expiry.formatted())").foregroundStyle(.secondary)
            HStack {
                if row.status == .pending {
                    Button("Approve") { decide(.approve, row, at: connection) }
                    Spacer()
                    Button("Deny", role: .destructive) { decide(.deny, row, at: connection) }
                } else {
                    Button("Revoke", role: .destructive) { decide(.revoke, row, at: connection) }
                }
            }.buttonStyle(.borderless).disabled(model.workInProgress)
        }
    }

    private func refresh() async {
        let start = generation
        if model.fixtureSign != nil {
            #if DEBUG && targetEnvironment(simulator)
            if ProcessInfo.processInfo.arguments.contains("--cloud-request"), broker == nil {
                broker = connections.first
                rows = [CloudGrant(id: UUID().uuidString.lowercased(), code: "123456", node: "claude-cloud",
                                   expiresAt: now + 86400000, pairUntil: now + 300000, status: .pending)]
            }
            #endif
            return
        }
        let primary = connections.filter { $0.configuration.origin == PrimaryBrowserAccess.origin }
        let candidates = PrivateBrowserExecutorPins.keys[PrimaryBrowserAccess.origin] == nil ? connections : primary
        for connection in candidates.sorted(by: { $0 === broker && $1 !== broker }) {
            guard !Task.isCancelled, generation == start else { return }
            let result: [CloudGrant]
            do {
                result = try await CloudGrants.live.list(now, sign: model.signer(for: connection))
            } catch {
                #if targetEnvironment(simulator)
                ProtectedLive.cloudStep("error-" + String(describing: type(of: error)))
                #endif
                continue
            }
            guard !Task.isCancelled, generation == start, model.isCurrent(connection) else { return }
            broker = connection
            #if targetEnvironment(simulator)
            ProtectedLive.cloudStep("rows-\(result.count)")
            #endif
            rows = result
            failed = false
            return
        }
        if !Task.isCancelled && generation == start { failed = true }
    }

    private func decide(_ action: CloudGrants.Action, _ row: CloudGrant, at connection: BrokerConnection) {
        Task {
            await model.perform {
                generation += 1
                let context = try await model.authenticate("Confirm Claude Cloud Tracker access for \(row.code)")
                defer { context.invalidate() }
                guard model.isCurrent(connection), broker === connection, row.live(now),
                      rows.contains(where: { $0.id == row.id && $0.status == row.status }) else { throw BrokerError.expired }
                if model.fixtureSign == nil {
                    let key = try model.keys.decisionSigningKey(for: connection, context: context)
                    try await CloudGrants.live.send(action, row, now) { try key.signature(for: $0).rawRepresentation }
                }
                rows.removeAll { $0.id == row.id }
                if action == .approve {
                    rows.append(CloudGrant(id: row.id, code: row.code, node: row.node, expiresAt: row.expiresAt,
                                           pairUntil: row.pairUntil, status: .approved))
                }
            }
        }
    }
}
