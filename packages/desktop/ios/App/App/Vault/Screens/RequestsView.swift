import SwiftUI

@available(iOS 17.0, *)
struct RequestsView: View {
    let model: VaultModel
    @Binding var notificationReview: InboxItem?
    var onTakeOver: ((PrivateBrowserOffer) -> Void)? = nil
    var close: (() -> Void)?
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) var scheme
    @State var reviewing: InboxItem?
    @State private var moveAvailable = false

    private var approvers: [BrokerConnection] {
        model.connections.filter { $0.configuration.role == .approver }
    }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { _ in
            if model.connections.isEmpty, moveAvailable {
                CredentialVaultMoveView(model: model)
            } else if approvers.isEmpty, !model.browsersToConnect.isEmpty {
                List { ProtectedBrowserSection(model: model) }
                    .scrollContentBackground(.hidden)
            } else if approvers.isEmpty {
                ContentUnavailableView("Recovery device", systemImage: "lock.shield",
                    description: Text("Use Settings to restore a verified backup."))
            } else {
                inbox(approvers)
            }
        }
        .sheet(item: $reviewing) { item in
            switch item.kind {
            case .release(let request):
                RequestReviewView(model: model, connection: item.connection, request: request)
            case .privateBrowser(let offer):
                PrivateBrowserReviewView(model: model, connection: item.connection, offer: offer, onTakeOver: onTakeOver)
            case .vaultAdd(let request):
                VaultAddReviewView(model: model, connection: item.connection, request: request)
            case .passwordImport(let request):
                ImportReviewView(model: model, connection: item.connection, request: request)
            }
        }
        .modifier(CredentialVaultMoveAvailability(model: model, available: $moveAvailable))
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { reviewing = nil }
        }
        .onChange(of: notificationReview?.id, initial: true) { _, _ in
            guard let notificationReview else { return }
            reviewing = notificationReview
            self.notificationReview = nil
        }
    }
}

@available(iOS 17.0, *)
struct PrivateBrowserReviewView: View {
    let model: VaultModel
    let connection: BrokerConnection
    let offer: PrivateBrowserOffer
    var onTakeOver: ((PrivateBrowserOffer) -> Void)? = nil
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme
    @State private var values: [String: String] = [:]
    @State private var submission: Task<Void, Never>?
    @State private var receipt = false

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Vault request").font(.headline)
                Spacer()
                Button(action: { dismiss() }) {
                    Image(systemName: "xmark")
                        .frame(minWidth: 36, minHeight: 36)
                }
                .accessibilityLabel(receipt ? "Done" : "Close")
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            Divider()
            TimelineView(.periodic(from: .now, by: 1)) { _ in
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        headerMeta
                        detailsCard
                        if receipt {
                            Label("Private entry completed", systemImage: "checkmark.circle.fill")
                                .font(.headline)
                                .foregroundStyle(.green)
                                .padding(16)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
                        } else if connection.live(offer), model.isCurrent(connection) {
                            if offer.profileRequest { profileApproval }
                            else if offer.action == "fill-card" { cardApproval }
                            else { entry.onDisappear { values = [:] } }
                            takeOverSection
                            refuseButton
                        } else {
                            Text("This private entry is no longer available.")
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(16)
                }
            }
        }
        .background(VaultTheme.canvas(scheme).ignoresSafeArea())
        .tint(VaultTheme.accentText(scheme))
        .onDisappear {
            values = [:]
            submission?.cancel()
        }
    }

    private var headerMeta: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                Text("Waiting")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(VaultTheme.accentText(scheme))
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .background(Capsule().fill(VaultTheme.primary(scheme).opacity(scheme == .light ? 0.22 : 0.16)))
                let secs = max(0, (connection.remaining(offer) + 999) / 1_000)
                Text(secs > 0 ? "Open \(secs) sec" : "Expired")
                    .font(.caption).foregroundStyle(.secondary).monospacedDigit()
            }
            Text(offer.action == "fill-card" ? "Payment card" : offer.action.replacingOccurrences(of: "-", with: " ").capitalized)
                .font(.title2.bold())
        }
    }

    @ViewBuilder private var takeOverSection: some View {
        if let onTakeOver {
            let isDisabled = connection.pollState.isOffline || model.workInProgress || submission != nil
            VStack(alignment: .leading, spacing: 8) {
                Button {
                    dismiss()
                    onTakeOver(offer)
                } label: {
                    Label(
                        connection.pollState.isOffline ? "Take over (Needs your Mac)" : "Take over",
                        systemImage: "macwindow"
                    )
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(isDisabled ? Color.secondary : Color.primary)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background(Capsule().fill(VaultTheme.card(scheme)))
                    .overlay(Capsule().stroke(VaultTheme.border(scheme), lineWidth: 1))
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("takeover-private-browser")
                .disabled(isDisabled)
                Text(connection.pollState.isOffline
                     ? "Needs your Mac to take over this secure browser."
                     : "Open the live secure browser on this iPhone. The agent stays paused while you have control.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    private var detailsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Request details").font(.headline)
            if offer.profileRequest {
                detailRow("Website", "Google and Slack")
            } else if offer.action == "fill-card" {
                detailRow("Shop address", offer.shopAddress)
            } else {
                detailRow("Website", offer.website)
            }
            detailRow("Broker", connection.machine.title)
            detailRow("Action", offer.action.replacingOccurrences(of: "-", with: " ").capitalized)
            if offer.action == "fill-card" {
                Text("Fill your saved card on \(offer.website). It does not press Pay.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
    }

    private func detailRow(_ label: String, _ value: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text(label).font(.subheadline).foregroundStyle(.secondary).frame(width: 84, alignment: .leading)
            Text(value).font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var refuseButton: some View {
        VStack(alignment: .leading, spacing: 8) {
            Button(role: .destructive) {
                values = [:]
                Task { if await model.refuse(offer, at: connection) { dismiss() } }
            } label: {
                Text("Refuse")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .buttonStyle(.bordered)
            .tint(.red)
            .accessibilityIdentifier("refuse-private-browser")
            .disabled(model.workInProgress || submission != nil)
            Text("Ends this request now. Nothing is shared.")
                .font(.footnote).foregroundStyle(.secondary)
        }
        .padding(.top, 8)
    }

    @ViewBuilder private var profileApproval: some View {
        let isDisabled = model.workInProgress || submission != nil
        if model.canUnlock(offer, at: connection) {
            VStack(alignment: .leading, spacing: 8) {
                Button {
                    submission = Task {
                        receipt = await model.unlock(offer, at: connection)
                        submission = nil
                    }
                } label: {
                    Label("Unlock with Face ID", systemImage: "faceid")
                        .font(.headline)
                        .foregroundStyle(isDisabled ? Color.secondary : VaultTheme.primaryContrast(scheme))
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(Capsule().fill(isDisabled ? Color.secondary.opacity(0.24) : VaultTheme.primary(scheme)))
                        .opacity(isDisabled ? 0.65 : 1)
                }
                .buttonStyle(.plain)
                .disabled(isDisabled)
                Text("Unlock this browser for one session. Each fill needs separate approval.")
                    .font(.footnote).foregroundStyle(.secondary)
                if offer.mayReopen {
                    Text("Harness may reopen the page once more during this session.")
                        .font(.footnote).foregroundStyle(.secondary)
                        .accessibilityIdentifier("profile-may-reopen")
                }
            }
        } else {
            Text("This browser unlock request is unavailable.").foregroundStyle(.secondary)
        }
    }

    @ViewBuilder private var cardApproval: some View {
        let isDisabled = model.workInProgress || submission != nil
        if model.canFillCard(offer, at: connection) {
            VStack(alignment: .leading, spacing: 8) {
                Button {
                    submission = Task {
                        receipt = await model.approveCard(offer, at: connection)
                        submission = nil
                    }
                } label: {
                    Label("Fill with Face ID", systemImage: "faceid")
                        .font(.headline)
                        .foregroundStyle(isDisabled ? Color.secondary : VaultTheme.primaryContrast(scheme))
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(Capsule().fill(isDisabled ? Color.secondary.opacity(0.24) : VaultTheme.primary(scheme)))
                        .opacity(isDisabled ? 0.65 : 1)
                }
                .buttonStyle(.plain)
                .disabled(isDisabled)
                Text("This fills the card on \(offer.website). It does not press Pay.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        } else {
            Text("No saved card is available for this request.").foregroundStyle(.secondary)
        }
    }
}

@available(iOS 17.0, *)
extension PrivateBrowserReviewView {
    private var entry: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Secure input").font(.headline)
            ForEach(offer.fieldNames, id: \.self) { name in
                ProtectedField(name.replacingOccurrences(of: "-", with: " ").capitalized,
                               text: Binding(get: { values[name] ?? "" }, set: { values[name] = $0 }),
                               secure: true)
                    .frame(minHeight: 36)
                    .accessibilityIdentifier(offer.fields == nil ? "private-browser-field" : "private-browser-field-\(name)")
            }
            Button(action: send) {
                Text("Approve and submit")
                    .font(.headline)
                    .foregroundStyle(VaultTheme.primaryContrast(scheme))
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(Capsule().fill(VaultTheme.primary(scheme)))
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("submit-private-browser-field")
            .disabled(!canSubmit || submission != nil)
            if submission != nil { ProgressView("Submitting") }
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
        .disabled(model.workInProgress)
    }

    private var canSubmit: Bool {
        offer.fieldNames.allSatisfy { !(values[$0] ?? "").isEmpty }
            && values.values.reduce(0) { $0 + $1.utf8.count } <= 8_192
    }

    private func send() {
        let submitted = offer.fieldNames.compactMap { values[$0] }
        values = [:]
        submission = Task {
            receipt = await model.submitPrivateFields(submitted, for: offer, at: connection)
            submission = nil
        }
    }
}
