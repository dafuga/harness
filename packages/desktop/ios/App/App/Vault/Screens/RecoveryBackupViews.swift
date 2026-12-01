import SwiftUI
import UIKit

@available(iOS 17.0, *)
struct RecoveryKeySetupView: View {
    let model: VaultModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @State private var secret = Data()
    @State private var formattedKey = ""
    @State private var confirmedSaved = false
    @State private var copied = false
    @State private var saved = false

    private var approvers: [BrokerConnection] {
        model.connections.filter { $0.configuration.role == .approver }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(formattedKey)
                        .font(.system(.callout, design: .monospaced))
                        .textSelection(.enabled)
                        .accessibilityIdentifier("recovery-key-value")
                    Button(copied ? "Copied (clears in 2 min)" : "Copy recovery key", systemImage: "doc.on.doc") {
                        copyTemporarily()
                    }
                    .disabled(formattedKey.isEmpty)
                } header: {
                    Text("Offline recovery key")
                } footer: {
                    Text("Save this key outside this iPhone (written down or in another password manager). It lets you restore your logins if you lose this phone or reset Face ID, without a second Apple device.")
                }

                Section {
                    Toggle("I saved this recovery key offline", isOn: $confirmedSaved)
                        .accessibilityIdentifier("confirm-recovery-key-saved")
                }

                Section {
                    Button("Encrypt and upload backup") {
                        Task {
                            if await model.saveRecoveryBackup(secret: secret, at: approvers) {
                                saved = true
                                wipeKey()
                                dismiss()
                            }
                        }
                    }
                    .disabled(!confirmedSaved || approvers.isEmpty || model.workInProgress || secret.count != 32)
                    .accessibilityIdentifier("save-recovery-backup")
                } footer: {
                    if approvers.isEmpty {
                        Text("Link a computer broker first so your encrypted backup can be stored there.")
                    } else {
                        Text("Your broker stores only encrypted backup versions and never receives this key.")
                    }
                }
            }
            .navigationTitle("Set up recovery key")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Later") {
                        wipeKey()
                        dismiss()
                    }
                }
            }
            .interactiveDismissDisabled(model.workInProgress)
        }
        .onAppear(perform: generateIfNeeded)
        .onDisappear(perform: wipeKey)
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { wipeKey() }
        }
    }

    private func generateIfNeeded() {
        guard secret.isEmpty else { return }
        if let fresh = try? VaultRecoveryBackup.generateKey(),
           let display = try? VaultRecoveryBackup.formatKey(fresh) {
            secret = fresh
            formattedKey = display
        }
    }

    private func copyTemporarily() {
        UIPasteboard.general.setItems(
            [[UIPasteboard.typeAutomatic: formattedKey]],
            options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(120)]
        )
        copied = true
    }

    private func wipeKey() {
        if !secret.isEmpty {
            secret.resetBytes(in: secret.startIndex..<secret.endIndex)
            secret = Data()
        }
        formattedKey = ""
        confirmedSaved = false
    }
}

@available(iOS 17.0, *)
struct UpdateRecoveryBackupView: View {
    let model: VaultModel
    @Environment(\.dismiss) private var dismiss
    @State private var keyText = ""
    @State private var updated = false

    private var approvers: [BrokerConnection] {
        model.connections.filter { $0.configuration.role == .approver }
    }

    var body: some View {
        Form {
            Section {
                ProtectedField("Offline recovery key", text: $keyText, secure: true)
                    .frame(minHeight: 28)
            } footer: {
                Text("Enter your saved HV1 recovery key to upload a fresh encrypted backup version to your linked computers.")
            }
            Button("Encrypt and upload new version") {
                Task {
                    let entered = keyText
                    keyText = ""
                    if await model.updateRecoveryBackup(keyText: entered, at: approvers) {
                        updated = true
                    }
                }
            }
            .disabled(keyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || approvers.isEmpty || model.workInProgress)
            if updated {
                Label("Recovery backup updated", systemImage: "checkmark.circle")
                    .foregroundStyle(.green)
            }
        }
        .navigationTitle("Update recovery backup")
        .onDisappear { keyText = "" }
    }
}

@available(iOS 17.0, *)
struct RestoreWithRecoveryKeyView: View {
    let model: VaultModel
    let connection: BrokerConnection
    @State private var keyText = ""
    @State private var versions: [BackupVersionInfo] = []
    @State private var selectedVersionID = ""
    @State private var confirm = false
    @State private var restoredCount: Int?

    var body: some View {
        Form {
            LabeledContent("Broker", value: connection.machine.title)
            Section {
                ProtectedField("Offline recovery key", text: $keyText, secure: true)
                    .frame(minHeight: 28)
                    .accessibilityIdentifier("restore-recovery-key-field")
            } footer: {
                Text("Enter your saved HV1 recovery key. No second Apple device or verification codes are needed.")
            }
            if !versions.isEmpty {
                Section("Backup version") {
                    Picker("Version", selection: $selectedVersionID) {
                        Text("Latest").tag("")
                        ForEach(versions) { version in
                            Text(versionLabel(version)).tag(version.id)
                        }
                    }
                }
            }
            Button("Restore vault", role: .destructive) { confirm = true }
                .disabled(keyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || model.workInProgress)
                .accessibilityIdentifier("restore-with-recovery-key-button")
            if let restoredCount {
                Label("Restored \(restoredCount) login\(restoredCount == 1 ? "" : "s")", systemImage: "checkmark.circle")
                    .foregroundStyle(.green)
            }
        }
        .navigationTitle("Restore with recovery key")
        .task {
            versions = await model.fetchRecoveryBackupVersions(at: connection)
        }
        .confirmationDialog("Replace this device’s vault entries?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Restore vault", role: .destructive) {
                Task {
                    let entered = keyText
                    keyText = ""
                    restoredCount = await model.restoreWithRecoveryKey(
                        entered,
                        versionID: selectedVersionID.isEmpty ? nil : selectedVersionID,
                        at: connection
                    )
                }
            }
        }
        .onDisappear { keyText = "" }
    }

    private func versionLabel(_ version: BackupVersionInfo) -> String {
        let date = Date(timeIntervalSince1970: TimeInterval(version.createdAt) / 1_000)
        return date.formatted(date: .abbreviated, time: .shortened)
    }
}
