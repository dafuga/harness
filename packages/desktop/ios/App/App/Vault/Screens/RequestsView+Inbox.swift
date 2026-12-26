import SwiftUI

@available(iOS 17.0, *)
extension RequestsView {
    func inbox(_ connections: [BrokerConnection]) -> some View {
        let pending = pendingItems(connections)
        return ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                #if targetEnvironment(simulator)
                if ProtectedLive.enabled {
                    card { ProfileControls() }
                }
                #endif
                if !model.browsersToConnect.isEmpty {
                    card { ProtectedBrowserSection(model: model) }
                }
                CloudGrantSection(model: model, connections: connections)
                card {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Waiting for you").font(.system(size: 17, weight: .bold))
                        if pending.isEmpty {
                            emptyPending(connections)
                        } else {
                            ForEach(Array(pending.enumerated()), id: \.element.id) { index, item in
                                if index > 0 { Divider() }
                                pendingRow(item)
                            }
                        }
                    }
                }
                card {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Computers").font(.headline)
                        ForEach(Array(connections.enumerated()), id: \.element.id) { index, connection in
                            if index > 0 { Divider() }
                            brokerStatus(connection)
                        }
                    }
                }
                ForEach(connections) { connection in
                    if let receipt = model.scopedImportReceipts(for: connection).last {
                        importReceipt(receipt, at: connection)
                    }
                }
            }
            .padding(16)
        }
        .refreshable { model.retryPoll() }
    }

    private func card<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        content()
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
    }

    private func pendingItems(_ connections: [BrokerConnection]) -> [InboxItem] {
        connections.flatMap { connection -> [InboxItem] in
            let releases = connection.requests.filter(connection.live).map {
                InboxItem(connection: connection, kind: .release($0))
            }
            let adds = connection.adds.filter(connection.live).map {
                InboxItem(connection: connection, kind: .vaultAdd($0))
            }
            let imports = connection.imports.filter(connection.live).map {
                InboxItem(connection: connection, kind: .passwordImport($0))
            }
            let privateEntry = connection.privateOffer.flatMap { offer in
                connection.live(offer) ? InboxItem(connection: connection, kind: .privateBrowser(offer)) : nil
            }
            return releases + adds + imports + [privateEntry].compactMap { $0 }
        }.sorted { $0.milliseconds < $1.milliseconds }
    }

    private func pendingRow(_ item: InboxItem) -> some View {
        let offline = item.connection.pollState.isOffline
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 10) {
                Circle()
                    .fill(offline ? Color.secondary : VaultTheme.primary(scheme))
                    .frame(width: 8, height: 8)
                    .padding(.top, 6)
                VStack(alignment: .leading, spacing: 4) {
                    Text(item.title).font(.system(size: 15, weight: .semibold))
                    Text(item.subtitle).font(.system(size: 13)).foregroundStyle(.secondary)
                    HStack(spacing: 8) {
                        Text("Open \((item.milliseconds + 999) / 1_000)s")
                            .font(.system(size: 12)).foregroundStyle(.secondary).monospacedDigit()
                        if offline {
                            Text("Needs your Mac")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.secondary)
                                .padding(.horizontal, 8).padding(.vertical, 3)
                                .background(Capsule().fill(Color.secondary.opacity(0.16)))
                        }
                    }
                }
            }
            Button { reviewing = item } label: {
                Text(offline ? "Read" : "Review")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(offline ? Color.primary : VaultTheme.primaryContrast(scheme))
                    .padding(.horizontal, 18)
                    .frame(minHeight: 40)
                    .background(Capsule().fill(offline ? Color.secondary.opacity(0.18) : VaultTheme.primary(scheme)))
            }
            .buttonStyle(.plain)
            .padding(.leading, 18)
            .accessibilityIdentifier(item.accessibilityID)
        }
    }

    @ViewBuilder
    private func emptyPending(_ connections: [BrokerConnection]) -> some View {
        if connections.contains(where: { $0.pollState == .checking }) {
            HStack(spacing: 10) {
                ProgressView().accessibilityHidden(true)
                Text("Checking for requests").foregroundStyle(.secondary)
            }
        } else if connections.allSatisfy({ $0.pollState.isOffline }) {
            VStack(alignment: .leading, spacing: 8) {
                Text("No connection to your Mac").font(.subheadline.weight(.semibold))
                Text("Saved logins and cards stay available on this iPhone.")
                    .font(.footnote).foregroundStyle(.secondary)
                Button("Try again", action: model.retryPoll)
                    .buttonStyle(.bordered)
            }
        } else {
            Text("No pending requests").foregroundStyle(.secondary)
        }
    }

    @ViewBuilder
    private func brokerStatus(_ connection: BrokerConnection) -> some View {
        HStack {
            Text(connection.machine.title).font(.subheadline.weight(.medium))
            Spacer()
            Text(connection.pollState.statusLabel)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .accessibilityIdentifier("broker-status-\(connection.machine.rawValue)")
            if connection.pollState.hasFailure {
                Button("Retry \(connection.machine.title)", systemImage: "arrow.clockwise", action: connection.retryPoll)
                    .labelStyle(.iconOnly)
                    .buttonStyle(.borderless)
            }
        }
        if case .failed(let failure) = connection.pollState, !failure.isOffline {
            Text(failure.message).font(.footnote).foregroundStyle(.secondary)
        } else if let issue = connection.importPollIssue {
            Text(issue.isOffline ? "Imports offline" : "Couldn’t check password imports")
                .font(.footnote).foregroundStyle(.secondary)
        }
    }
}

@available(iOS 17.0, *)
extension RequestsView {
    private func importReceipt(_ receipt: StoredImportReceipt, at connection: BrokerConnection) -> some View {
        let isLogin = receipt.isVaultAdd
        return card {
            VStack(alignment: .leading, spacing: 6) {
                Text("\(isLogin ? "Latest login" : "Latest import") · \(connection.machine.title)")
                    .font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
                Label(isLogin ? "Login saved" : (receipt.confirmed ? "Password import confirmed" : "Password import saved"),
                      systemImage: receipt.confirmed ? "checkmark.seal" : "checkmark.circle")
                if !receipt.confirmed {
                    Text(receipt.expiresAt > .now
                         ? "Waiting for \(connection.machine.title) to confirm."
                         : "Saved on this iPhone.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
        }
    }
}
