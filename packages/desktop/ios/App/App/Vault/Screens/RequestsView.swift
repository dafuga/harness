import SwiftUI

@available(iOS 17.0, *)
struct RequestsView: View {
    let model: VaultModel
    @Binding var notificationReview: InboxItem?
    var close: (() -> Void)?
    @Environment(\.scenePhase) private var scenePhase
    @State var reviewing: InboxItem?
    @State private var moveAvailable = false

    private var approvers: [BrokerConnection] {
        model.connections.filter { $0.configuration.role == .approver }
    }

    var body: some View {
        NavigationStack {
            TimelineView(.periodic(from: .now, by: 1)) { _ in
                if model.connections.isEmpty, moveAvailable {
                    CredentialVaultMoveView(model: model)
                } else if approvers.isEmpty, !model.browsersToConnect.isEmpty {
                    List { ProtectedBrowserSection(model: model) }
                } else if approvers.isEmpty {
                    ContentUnavailableView("Recovery device", systemImage: "lock.shield",
                        description: Text("Use Settings to restore a verified backup."))
                } else {
                    inbox(approvers)
                }
            }
            .navigationTitle("Requests")
            .toolbar {
                if let close {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Done", action: close).accessibilityIdentifier("close-vault")
                    }
                }
                if !approvers.isEmpty {
                    ToolbarItem(placement: .primaryAction) {
                        Button("Refresh requests", systemImage: "arrow.clockwise", action: model.retryPoll)
                    }
                }
            }
            .sheet(item: $reviewing) { item in
                switch item.kind {
                case .release(let request):
                    RequestReviewView(model: model, connection: item.connection, request: request)
                case .privateBrowser(let offer):
                    PrivateBrowserReviewView(model: model, connection: item.connection, offer: offer)
                case .vaultAdd(let request):
                    VaultAddReviewView(model: model, connection: item.connection, request: request)
                case .passwordImport(let request):
                    ImportReviewView(model: model, connection: item.connection, request: request)
                }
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
    @Environment(\.dismiss) private var dismiss
    @State private var values: [String: String] = [:]
    @State private var submission: Task<Void, Never>?
    @State private var receipt = false

    var body: some View {
        NavigationStack {
            TimelineView(.periodic(from: .now, by: 1)) { _ in
                Form {
                    Section("Request") {
                        LabeledContent("Broker", value: connection.machine.title)
                        if offer.profileRequest {
                            LabeledContent("Profile", value: "Google and Slack")
                        } else if offer.action == "fill-card" {
                            LabeledContent("Shop address", value: offer.shopAddress)
                        } else { LabeledContent("Website", value: offer.website) }
                        LabeledContent("Action", value: offer.action.replacingOccurrences(of: "-", with: " ").capitalized)
                    }
                    if receipt {
                        Label("Private entry completed", systemImage: "checkmark.circle")
                    } else if connection.live(offer), model.isCurrent(connection) {
                        if offer.profileRequest { profileApproval }
                        else if offer.action == "fill-card" { cardApproval }
                        else { entry.onDisappear { values = [:] } }
                        refuseButton
                    } else {
                        Text("This private entry is no longer available.").foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("Private entry")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(receipt ? "Done" : "Close") { dismiss() }
                }
            }
        }
        .onDisappear {
            values = [:]
            submission?.cancel()
        }
    }

    private var refuseButton: some View {
        Section {
            Button("Refuse", role: .destructive) {
                values = [:]
                Task { if await model.refuse(offer, at: connection) { dismiss() } }
            }
            .accessibilityIdentifier("refuse-private-browser")
            .disabled(model.workInProgress || submission != nil)
        } footer: {
            Text("Ends this request now. Nothing is shared.")
        }
    }

    @ViewBuilder private var profileApproval: some View {
        if model.canUnlock(offer, at: connection) {
            Section {
                Button("Unlock with Face ID") {
                    submission = Task {
                        receipt = await model.unlock(offer, at: connection)
                        submission = nil
                    }
                }
                .disabled(model.workInProgress || submission != nil)
            } footer: {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Unlock this browser for one session. Each fill needs separate approval.")
                    if offer.mayReopen {
                        Text("Harness may reopen the page once more during this session.")
                            .accessibilityIdentifier("profile-may-reopen")
                    }
                }
            }
        } else {
            Text("This browser unlock request is unavailable.")
        }
    }

    @ViewBuilder private var cardApproval: some View {
        if model.canFillCard(offer, at: connection) {
            Section {
                Button("Approve card fill with Face ID") {
                    submission = Task {
                        receipt = await model.approveCard(offer, at: connection)
                        submission = nil
                    }
                }
                .disabled(model.workInProgress || submission != nil)
            } footer: {
                Text("Fill the form only. This does not approve a purchase.")
            }
        } else {
            Text("No saved card is available for this request.")
        }
    }
}

@available(iOS 17.0, *)
extension PrivateBrowserReviewView {
    private var entry: some View {
        Section("Secure input") {
            ForEach(offer.fieldNames, id: \.self) { name in
                ProtectedField(name.replacingOccurrences(of: "-", with: " ").capitalized,
                               text: Binding(get: { values[name] ?? "" }, set: { values[name] = $0 }),
                               secure: true)
                    .frame(minHeight: 28)
                    .accessibilityIdentifier(offer.fields == nil ? "private-browser-field" : "private-browser-field-\(name)")
            }
            Button("Approve and submit", action: send)
                .accessibilityIdentifier("submit-private-browser-field")
                .disabled(!canSubmit || submission != nil)
            if submission != nil { ProgressView("Submitting") }
        }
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
