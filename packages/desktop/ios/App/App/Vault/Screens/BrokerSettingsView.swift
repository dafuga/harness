import SwiftUI

@available(iOS 17.0, *)
struct BrokerSettingsView: View {
    let model: VaultModel
    @Binding var alertsEnabled: Bool
    @State private var publicEnrollment: PublicEnrollment?
    @State private var showPairing = false
    @State private var showRecoverySetup = false
    @State private var moveAvailable = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Button("Pair a computer", systemImage: "qrcode.viewfinder") { showPairing = true }
                        .accessibilityIdentifier("pair-computer")
                    if moveAvailable { CredentialVaultMoveRow(model: model) }
                }
                ForEach(model.connections) { connection in
                    Section(connection.machine.title) {
                        NavigationLink {
                            BrokerConnectionView(model: model, connection: connection, draft: connection.configuration)
                        } label: {
                            LabeledContent("Connection", value: connection.configuration.origin)
                        }
                    }
                }
                Section {
                    Toggle("Request notifications", isOn: $alertsEnabled)
                } footer: {
                    #if VAULT_APNS
                    Text("Paired computers with push enabled can send alerts when the app is closed.")
                    #else
                    Text("New requests are checked while the app is open.")
                    #endif
                }
                Section("Encrypted backup") {
                    let approvers = model.connections.filter { $0.configuration.role == .approver }
                    if let recovery = model.recoveryBackup {
                        LabeledContent("Offline recovery backup") {
                            Text(Date(timeIntervalSince1970: TimeInterval(recovery.lastBackedUpAt) / 1_000)
                                .formatted(date: .abbreviated, time: .shortened))
                                .foregroundStyle(.secondary)
                        }
                        NavigationLink("Update recovery backup") {
                            UpdateRecoveryBackupView(model: model)
                        }
                        .disabled(approvers.isEmpty)
                        Button("Create new recovery key") { showRecoverySetup = true }
                            .disabled(approvers.isEmpty || model.workInProgress)
                    } else {
                        Button("Set up offline recovery key", systemImage: "key.fill") { showRecoverySetup = true }
                            .disabled(approvers.isEmpty || model.workInProgress)
                            .accessibilityIdentifier("settings-setup-recovery-key")
                    }
                    NavigationLink("Restore with recovery key") {
                        BackupBrokerSelection(connections: model.connections) { connection in
                            RestoreWithRecoveryKeyView(model: model, connection: connection)
                        }
                    }
                    .disabled(model.connections.isEmpty)
                    NavigationLink("Export backup") {
                        BackupBrokerSelection(connections: approvers) { connection in
                            ExportBackupView(model: model, connection: connection)
                        }
                    }
                    .disabled(approvers.isEmpty)
                    NavigationLink("Restore backup") {
                        BackupBrokerSelection(connections: model.connections) { connection in
                            RestoreBackupView(model: model, connection: connection)
                        }
                    }
                    NavigationLink("Recovery keys") {
                        BackupBrokerSelection(connections: model.connections) { connection in
                            Button("Show recovery keys") {
                                Task { publicEnrollment = await model.recoveryKeys(for: connection) }
                            }
                            .disabled(model.workInProgress)
                        }
                    }
                }
            }
            .navigationTitle("Settings")
            .modifier(CredentialVaultMoveAvailability(model: model, available: $moveAvailable))
            .sheet(isPresented: $showPairing) { PairingView(model: model) }
            .sheet(isPresented: $showRecoverySetup) { RecoveryKeySetupView(model: model) }
            .sheet(item: $publicEnrollment) { enrollment in
                EnrollmentView(enrollment: enrollment)
            }
        }
    }
}

@available(iOS 17.0, *)
private struct BrokerConnectionView: View {
    let model: VaultModel
    let connection: BrokerConnection
    @State var draft: BrokerConfiguration
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        Form {
            Section("Device") {
                TextField("HTTPS broker origin", text: $draft.origin)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                TextField("Device ID", text: $draft.deviceID)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Picker("Role", selection: $draft.role) {
                    Text("Approver").tag(DeviceRole.approver)
                    Text("Recovery").tag(DeviceRole.recovery)
                }
            }
            if connection.configuration.role == .approver {
                NavigationLink("Pair browser viewer") {
                    BrowserViewerPairingView(model: model, connection: connection)
                }
            }
        }
        .navigationTitle(connection.machine.title)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") {
                    Task {
                        draft.origin = draft.origin.trimmingCharacters(in: .whitespacesAndNewlines)
                        draft.deviceID = draft.deviceID.trimmingCharacters(in: .whitespacesAndNewlines)
                        if await model.configure(draft, for: connection) { dismiss() }
                    }
                }
                .disabled(model.workInProgress)
            }
        }

    }
}

@available(iOS 17.0, *)
private struct BrowserViewerPairingView: View {
    let model: VaultModel
    let connection: BrokerConnection
    @Environment(\.scenePhase) private var scenePhase
    @State private var code = ""
    @State private var paired = false
    @State private var submission: Task<Void, Never>?

    var body: some View {
        Form {
            LabeledContent("Computer", value: connection.machine.title)
            if connection.fixture != nil { Text("MOCK").font(.caption).foregroundStyle(.secondary) }
            if paired {
                Label("Browser viewer paired", systemImage: "checkmark.circle")
            } else {
                Section {
                    ProtectedField("Six-digit code", text: $code, secure: true, keyboard: .numberPad)
                        .frame(minHeight: 28)
                    Button("Approve viewer", action: approve)
                        .disabled(!BrokerProtocol.validViewerCode(code) || submission != nil || model.workInProgress)
                    if submission != nil { ProgressView("Approving") }
                } footer: {
                    Text("Enter the code shown on the private browser viewer.")
                }
            }
        }
        .navigationTitle("Pair browser viewer")
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { clear() }
        }
        .onDisappear(perform: clear)
    }

    private func approve() {
        let submitted = code
        code = ""
        submission = Task {
            paired = await model.approveBrowserViewer(code: submitted, at: connection)
            submission = nil
        }
    }

    private func clear() {
        code = ""
        submission?.cancel()
    }
}
