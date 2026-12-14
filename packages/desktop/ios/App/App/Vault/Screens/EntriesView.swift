import SwiftUI

@available(iOS 17.0, *)
struct EntriesView: View {
    let model: VaultModel
    @Environment(\.scenePhase) private var scenePhase
    @State private var showCard = false
    @State private var editing: VaultEntry?
    @State private var deleting: EntryLabel?
    @State private var showRecoverySetup = false
    @State private var showRecoveryRestore = false

    var body: some View {
        NavigationStack {
            Group {
                if model.entries.isEmpty {
                    ContentUnavailableView {
                        Label("Your vault is empty", systemImage: "lock")
                    } description: {
                        Text("Add a credential using the service name your broker requests.")
                    } actions: {
                        if !model.connections.isEmpty {
                            Button("Restore with recovery key") { showRecoveryRestore = true }
                                .buttonStyle(.bordered)
                                .accessibilityIdentifier("empty-restore-recovery-key")
                        }
                    }
                } else {
                    List {
                        if model.shouldOfferRecoverySetup {
                            Section {
                                VStack(alignment: .leading, spacing: 6) {
                                    Label("Set up an offline recovery key", systemImage: "key.fill")
                                        .font(.headline)
                                    Text("Protect your existing logins in case you lose this iPhone or reset Face ID.")
                                        .font(.subheadline)
                                        .foregroundStyle(.secondary)
                                    Button("Set up recovery key") { showRecoverySetup = true }
                                        .buttonStyle(.borderedProminent)
                                        .accessibilityIdentifier("offer-recovery-key-setup")
                                        .padding(.top, 2)
                                }
                                .padding(.vertical, 4)
                            }
                        }
                        Section {
                            ForEach(model.entries) { label in
                                Button {
                                    Task {
                                        if let entry = await model.read(label), scenePhase != .background {
                                            editing = entry
                                        }
                                    }
                                } label: {
                                    Label(label.service, systemImage: "lock")
                                }
                                .swipeActions {
                                    Button("Delete", role: .destructive) { deleting = label }
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Vault")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Payment card", systemImage: "creditcard") { showCard = true }
                        .accessibilityIdentifier("vault-card")
                }
                ToolbarItem(placement: .primaryAction) {
                    Button("Add entry", systemImage: "plus") {
                        editing = VaultEntry(service: "", username: "", password: "")
                    }
                    .accessibilityIdentifier("add-entry")
                }
            }
            .sheet(isPresented: $showCard) { CardEditor(model: model) }
            .sheet(item: $editing) { entry in
                EntryEditor(model: model, entry: entry)
            }
            .sheet(isPresented: $showRecoverySetup) {
                RecoveryKeySetupView(model: model)
            }
            .sheet(isPresented: $showRecoveryRestore) {
                NavigationStack {
                    BackupBrokerSelection(connections: model.connections) { connection in
                        RestoreWithRecoveryKeyView(model: model, connection: connection)
                    }
                }
            }
            .confirmationDialog("Delete this vault entry?", isPresented: Binding(
                get: { deleting != nil },
                set: { if !$0 { deleting = nil } }
            ), presenting: deleting) { label in
                Button("Delete", role: .destructive) { Task { await model.delete(label) } }
                    .accessibilityIdentifier("confirm-delete-entry")
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                showCard = false
                editing = nil
                deleting = nil
            }
        }
    }
}

@available(iOS 17.0, *)
struct EntryEditor: View {
    let model: VaultModel
    @State private var entry: VaultEntry
    private let lockService: Bool
    private let lockAccount: Bool
    @Environment(\.dismiss) private var dismiss

    init(model: VaultModel, entry: VaultEntry, lockService: Bool = false, lockAccount: Bool = false) {
        self.model = model
        _entry = State(initialValue: entry)
        self.lockService = lockService
        self.lockAccount = lockAccount
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Credential") {
                    ProtectedField("Service", text: $entry.service).frame(minHeight: 28).disabled(lockService)
                    ProtectedField("Username", text: $entry.username).frame(minHeight: 28).disabled(lockAccount)
                    ProtectedField("Password", text: $entry.password, secure: true).frame(minHeight: 28)
                }
                Section {
                    Toggle("2FA every time", isOn: $entry.twoFactorEveryTime)
                        .accessibilityIdentifier("entry-two-factor-every-time")
                } footer: {
                    Text("Require a fresh verification code and phone approval for every request for this entry.")
                }
                Section("Optional") {
                    ProtectedField("Notes", text: $entry.notes).frame(minHeight: 28)
                }
            }
            .navigationTitle("Vault entry")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task {
                            entry.service = entry.service.trimmingCharacters(in: .whitespacesAndNewlines)
                            if await model.save(entry) { dismiss() }
                        }
                    }
                    .disabled(model.workInProgress || entry.service.isEmpty || entry.password.isEmpty)
                }
            }
            .interactiveDismissDisabled(model.workInProgress)
        }
        .onDisappear { entry = VaultEntry(service: "", username: "", password: "") }
    }
}

@available(iOS 17.0, *)
struct CardEditor: View {
    let model: VaultModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @State private var number = ""
    @State private var month = ""
    @State private var year = ""
    @State private var code = ""
    @State private var saved: Bool?
    @State private var pending: Task<Void, Never>?
    private var card: VaultCard {
        VaultCard(number: number, month: month, year: year, verificationCode: code)
    }

    var body: some View {
        NavigationStack {
            Form {
                if saved == true {
                    Label("Card saved on this iPhone", systemImage: "creditcard")
                    Button("Remove card", role: .destructive) { update(remove: true) }
                } else if saved == false {
                    Section {
                        ProtectedField("Card number", text: $number, secure: true, keyboard: .numberPad)
                        ProtectedField("Expiry month (MM)", text: $month, secure: true, keyboard: .numberPad)
                        ProtectedField("Expiry year (YYYY)", text: $year, secure: true, keyboard: .numberPad)
                        ProtectedField("Security code", text: $code, secure: true, keyboard: .numberPad)
                    } footer: {
                        Text("This card stays on this iPhone. It’s excluded from backups. Each use requires Face ID.")
                    }
                } else { Text("Card storage unavailable") }
            }
            .privacySensitive().opacity(phase == .active ? 1 : 0)
            .disabled(model.workInProgress)
            .navigationTitle("Payment card").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                if saved == false {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Save") { update(remove: false) }.disabled(!card.validForEntry || model.workInProgress)
                    }
                }
            }
        }
        .onAppear { saved = try? model.vault.hasCard() }
        .onDisappear { pending?.cancel(); number = ""; month = ""; year = ""; code = "" }
    }
    private func update(remove: Bool) {
        pending = Task {
            if await model.perform(at: nil, {
                if remove { try await model.vault.deleteCard() }
                else { try await model.vault.saveCard(card) }
            }) { dismiss() }
        }
    }
}
