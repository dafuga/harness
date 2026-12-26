import SwiftUI

@available(iOS 17.0, *)
struct EntriesView: View {
    let model: VaultModel
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) private var scheme
    @State private var query = ""
    @State private var showCard = false
    @State private var hasSavedCard = false
    @State private var editing: VaultEntry?
    @State private var editingLabel: EntryLabel?
    @State private var showRecoverySetup = false
    @State private var showRecoveryRestore = false

    private var filteredEntries: [EntryLabel] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !needle.isEmpty else { return model.entries }
        return model.entries.filter { $0.service.lowercased().contains(needle) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                searchField
                if model.shouldOfferRecoverySetup {
                    recoveryBanner
                }
                loginsCard
                cardsCard
            }
            .padding(16)
        }
        .onAppear { hasSavedCard = (try? model.vault.hasCard()) == true }
        .sheet(isPresented: $showCard, onDismiss: {
            hasSavedCard = (try? model.vault.hasCard()) == true
        }) { CardEditor(model: model) }
        .sheet(item: $editing, onDismiss: { editingLabel = nil }) { entry in
            EntryEditor(model: model, entry: entry, existingLabel: editingLabel)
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
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                showCard = false
                editing = nil
                editingLabel = nil
            }
        }
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField("Find a login or card", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityIdentifier("vault-search")
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 42)
        .background(Capsule().fill(VaultTheme.card(scheme)))
        .overlay(Capsule().stroke(VaultTheme.border(scheme), lineWidth: 1))
    }

    private var recoveryBanner: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Set up an offline recovery key", systemImage: "key.fill").font(.headline)
            Text("Protect your existing logins in case you lose this iPhone or reset Face ID.")
                .font(.subheadline).foregroundStyle(.secondary)
            Button {
                showRecoverySetup = true
            } label: {
                Text("Set up recovery key")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(VaultTheme.primaryContrast(scheme))
                    .padding(.horizontal, 16)
                    .frame(minHeight: 40)
                    .background(Capsule().fill(VaultTheme.primary(scheme)))
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("offer-recovery-key-setup")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
    }

    private var loginsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Logins").font(.system(size: 17, weight: .bold))
                Spacer()
                Button {
                    editingLabel = nil
                    editing = VaultEntry(service: "", username: "", password: "")
                } label: {
                    Label("Add login", systemImage: "plus")
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 12).frame(minHeight: 36)
                        .background(Capsule().fill(VaultTheme.canvas(scheme)))
                        .overlay(Capsule().stroke(VaultTheme.border(scheme), lineWidth: 1))
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("add-entry")
            }
            if filteredEntries.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text(query.isEmpty ? "Your vault is empty" : "No matching logins")
                        .font(.subheadline.weight(.semibold))
                    Text(query.isEmpty
                         ? "Add a credential using the service name your broker requests."
                         : "Try another service name.")
                        .font(.footnote).foregroundStyle(.secondary)
                    if query.isEmpty, !model.connections.isEmpty {
                        Button("Restore with recovery key") { showRecoveryRestore = true }
                            .buttonStyle(.bordered)
                            .accessibilityIdentifier("empty-restore-recovery-key")
                    }
                }
            } else {
                ForEach(Array(filteredEntries.enumerated()), id: \.element.id) { index, label in
                    if index > 0 { Divider() }
                    Button {
                        Task {
                            if let entry = await model.read(label), scenePhase != .background {
                                editingLabel = label
                                editing = entry
                            }
                        }
                    } label: {
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(label.service).font(.subheadline.weight(.semibold))
                                Text(label.twoFactorEveryTime ? "Face ID + 2FA every time" : "Saved on this iPhone")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.tertiary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            Text("Passwords stay hidden. Agents never see a password.")
                .font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
    }

    private var cardsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Cards").font(.system(size: 17, weight: .bold))
                Spacer()
                Button { showCard = true } label: {
                    Label(hasSavedCard ? "Manage card" : "Add card", systemImage: hasSavedCard ? "creditcard" : "plus")
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 12).frame(minHeight: 36)
                        .background(Capsule().fill(VaultTheme.canvas(scheme)))
                        .overlay(Capsule().stroke(VaultTheme.border(scheme), lineWidth: 1))
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("vault-card")
            }
            if hasSavedCard {
                HStack {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Payment card").font(.subheadline.weight(.semibold))
                        Text("Saved on this iPhone · Face ID").font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    Text("On this iPhone")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(Capsule().fill(Color.secondary.opacity(0.16)))
                }
            } else {
                Text("No saved card yet. Add a card on this iPhone to fill payment forms with Face ID.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Text("Full card numbers are never shown. Cards stay on this iPhone behind Face ID.")
                .font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
    }
}

@available(iOS 17.0, *)
struct EntryEditor: View {
    let model: VaultModel
    @State private var entry: VaultEntry
    private let existingLabel: EntryLabel?
    private let lockService: Bool
    private let lockAccount: Bool
    @State private var confirmingDelete = false
    @Environment(\.dismiss) private var dismiss

    init(
        model: VaultModel,
        entry: VaultEntry,
        existingLabel: EntryLabel? = nil,
        lockService: Bool = false,
        lockAccount: Bool = false
    ) {
        self.model = model
        _entry = State(initialValue: entry)
        self.existingLabel = existingLabel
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
                if existingLabel != nil {
                    Section {
                        Button("Delete login", role: .destructive) { confirmingDelete = true }
                            .disabled(model.workInProgress)
                            .accessibilityIdentifier("delete-entry")
                    }
                }
            }
            .confirmationDialog("Delete this vault entry?", isPresented: $confirmingDelete) {
                if let existingLabel {
                    Button("Delete", role: .destructive) {
                        Task {
                            await model.delete(existingLabel)
                            dismiss()
                        }
                    }
                    .accessibilityIdentifier("confirm-delete-entry")
                }
            }
            .navigationTitle("Vault entry")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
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
