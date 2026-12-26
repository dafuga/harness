import SwiftUI

@available(iOS 17.0, *)
struct RequestReviewView: View {
    let model: VaultModel
    let connection: BrokerConnection
    let request: BrokerRequest
    @Environment(\.dismiss) var dismiss
    @Environment(\.colorScheme) var scheme
    @State var otp = ""
    @State var selection: UUID?
    @State private var showCommand = false
    @State private var clockTick: Int64 = 0
    @State var adding: VaultEntry?

    var approvalOnly: Bool { request.approvalOnly == true }
    /// True when approving releases a saved password.
    var releasesLogin: Bool { !approvalOnly && request.codeOnly != true }
    private var missingEntry: Bool { releasesLogin && model.accounts(for: request) == .missing }
    var actionsDisabled: Bool {
        model.workInProgress || !model.isCurrent(connection) || !connection.live(request) || clockTick >= request.expiresAt
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Vault request").font(.headline)
                Spacer()
                Button(action: { dismiss() }) {
                    Image(systemName: "xmark")
                        .frame(minWidth: 36, minHeight: 36)
                }
                .accessibilityLabel("Close")
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    headerMeta
                    summary
                    if missingEntry {
                        missingItem
                    } else if releasesLogin {
                        card {
                            VaultAccountPickerSection(
                                match: model.accounts(for: request), site: request.site ?? request.service,
                                requestedAccount: request.account, selection: $selection
                            )
                        }
                    }
                    commandDetails
                    if !missingEntry { approval }
                }
                .padding(16)
            }
        }
        .background(VaultTheme.canvas(scheme).ignoresSafeArea())
        .tint(VaultTheme.accentText(scheme))
        .sheet(item: $adding) { entry in
            EntryEditor(model: model, entry: entry, lockService: true, lockAccount: request.account != nil)
        }
        .interactiveDismissDisabled(model.workInProgress)
        .task {
            while !Task.isCancelled {
                clockTick = connection.releaseClock.now
                do { try await Task.sleep(for: .seconds(1)) } catch { return }
            }
        }
        .onDisappear { otp = "" }
    }

    func card<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        content()
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
    }

    private var headerMeta: some View {
        let seconds = max(0, (request.expiresAt - max(clockTick, connection.releaseClock.now) + 999) / 1_000)
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                Text(connection.pollState.isOffline ? "Needs your Mac" : "Waiting")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(connection.pollState.isOffline ? Color.secondary : VaultTheme.accentText(scheme))
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .background(Capsule().fill(
                        connection.pollState.isOffline
                            ? Color.secondary.opacity(0.16)
                            : VaultTheme.primary(scheme).opacity(scheme == .light ? 0.22 : 0.16)
                    ))
                Text(seconds > 0 ? "Open \(seconds)s" : "Expired")
                    .font(.caption).foregroundStyle(.secondary).monospacedDigit()
            }
            Text(approvalOnly || request.codeOnly == true ? request.reason : request.service)
                .font(.title2.bold())
        }
    }

    private var summary: some View {
        card {
            VStack(alignment: .leading, spacing: 10) {
                Text("Request details").font(.headline)
                kvRow("Broker", connection.machine.title)
                if connection.pollState.isOffline {
                    Text("Offline · Needs your Mac").font(.caption).foregroundStyle(.secondary)
                }
                kvRow("Service", request.service)
                kvRow("Action", request.action)
                kvRow("Tracker item", request.itemId)
                    .accessibilityIdentifier("request-tracker-item")
                kvRow("Session", request.session)
                Text(request.reason).font(.subheadline).foregroundStyle(.secondary)
                modeNote.font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    func kvRow(_ label: String, _ value: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text(label).font(.subheadline).foregroundStyle(.secondary).frame(width: 92, alignment: .leading)
            Text(value).font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder private var modeNote: some View {
        if approvalOnly {
            Label("Approval only · No vault item needed", systemImage: "checkmark.shield")
        } else if request.codeOnly == true {
            Label("Verification code only · No password is sent", systemImage: "number")
        } else if request.deferredOtp == true {
            Label("Password now · A code may be asked for next", systemImage: "faceid")
        } else if model.requiresServiceOTP(for: request, entry: selection) {
            Label("Fresh phone approval required", systemImage: "faceid")
        }
    }

    private var commandDetails: some View {
        card {
            VStack(alignment: .leading, spacing: 8) {
                Text("Session key fingerprint").font(.subheadline.weight(.semibold))
                Text(request.sessionKeyFingerprint.prefix(32) + "\n" + request.sessionKeyFingerprint.suffix(32))
                    .font(.footnote.monospaced())
                    .foregroundStyle(.secondary)
                DisclosureGroup("Command details", isExpanded: $showCommand) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(request.command.executable).font(.footnote.monospaced())
                        ForEach(Array(request.command.args.enumerated()), id: \.offset) { _, argument in
                            Text(argument).font(.footnote.monospaced())
                        }
                        kvRow("Directory", request.command.cwd)
                        if let uid = request.clientUid {
                            kvRow("Linux UID", String(uid))
                        }
                    }
                    .padding(.top, 6)
                }
                .font(.subheadline)
            }
        }
    }
}
