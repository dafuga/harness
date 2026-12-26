import SwiftUI

/// App design palette matching Hub --hx-color-hub-* tokens in dark and light mode.
@available(iOS 17.0, *)
enum VaultTheme {
    static func canvas(_ scheme: ColorScheme) -> Color {
        scheme == .light
            ? Color(red: 251 / 255, green: 250 / 255, blue: 248 / 255)
            : Color(red: 25 / 255, green: 25 / 255, blue: 25 / 255)
    }

    static func card(_ scheme: ColorScheme) -> Color {
        scheme == .light
            ? Color(red: 243 / 255, green: 242 / 255, blue: 238 / 255)
            : Color(red: 33 / 255, green: 33 / 255, blue: 33 / 255)
    }

    static func primary(_ scheme: ColorScheme) -> Color {
        // Hub gold (#F3C33B) in both dark and light mode, never brown.
        Color(red: 243 / 255, green: 195 / 255, blue: 59 / 255)
    }

    static func primaryContrast(_ scheme: ColorScheme) -> Color {
        Color(red: 25 / 255, green: 25 / 255, blue: 25 / 255)
    }

    static func accentText(_ scheme: ColorScheme) -> Color {
        // Design --accent: #6E5510 dark gold on light surfaces, #F3C33B on dark.
        scheme == .light
            ? Color(red: 110 / 255, green: 85 / 255, blue: 16 / 255)
            : primary(scheme)
    }

    static func chipActiveText(_ scheme: ColorScheme) -> Color {
        accentText(scheme)
    }

    static func border(_ scheme: ColorScheme) -> Color {
        scheme == .light ? Color.black.opacity(0.09) : Color.white.opacity(0.10)
    }
}

/// The Vault screens of the Harness app. Secrets stay in these native views: the web view only
/// asks for them to be shown and never receives a request, an entry or a decision.
@available(iOS 17.0, *)
struct VaultRootView: View {
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) private var scheme
    @State var model = VaultModel.make()
    @State var tab = Tab.requests
    @State var didPickInitialTab = false
    @State var showSettings = false
    @State var requestToOpen: BrokerPushTarget?
    @State var notificationReview: InboxItem?
    @State var pendingInitialRequestId: String?
    @AppStorage("vault-request-notifications") var alertsEnabled = false
    let notifications: VaultNotifications
    var invite: PairingOffer?
    var initialRequestId: String? = nil
    var onTakeOver: ((PrivateBrowserOffer) -> Void)? = nil
    let close: () -> Void

    private var pendingCount: Int {
        model.connections
            .filter { $0.configuration.role == .approver }
            .reduce(0) { total, conn in
                let liveOffer = conn.privateOffer.map { conn.live($0) ? 1 : 0 } ?? 0
                return total
                    + conn.requests.filter(conn.live).count
                    + conn.adds.filter(conn.live).count
                    + conn.imports.filter(conn.live).count
                    + liveOffer
            }
    }

    var body: some View {
        VStack(spacing: 0) {
            topHeader
            tabChips
            Group {
                switch tab {
                case .requests:
                    RequestsView(model: model, notificationReview: $notificationReview, onTakeOver: onTakeOver, close: nil)
                case .entries:
                    EntriesView(model: model)
                case .history:
                    VaultHistoryPlaceholderView()
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(VaultTheme.canvas(scheme).ignoresSafeArea())
        .tint(VaultTheme.accentText(scheme))
        .onAppear {
            if !didPickInitialTab {
                didPickInitialTab = true
                tab = pendingCount > 0 ? .requests : .entries
            }
        }
        .sheet(isPresented: $showSettings) {
            BrokerSettingsView(model: model, alertsEnabled: $alertsEnabled)
        }
        .onChange(of: notifications.tappedRequest, initial: true) { _, target in
            guard let target else { return }
            notifications.tappedRequest = nil
            openNotification(target)
        }
        .onChange(of: initialRequestId, initial: true) { _, target in
            pendingInitialRequestId = target
            openInitialRequestIfPresent()
        }
        .onChange(of: model.connections.count) { _, _ in
            openInitialRequestIfPresent()
        }
        .task(id: RegistrationScope(phase: scenePhase, enabled: alertsEnabled)) { await register() }
        .overlay {
            if scenePhase == .background {
                Rectangle().fill(.background).ignoresSafeArea()
                    .overlay(Image(systemName: "lock.shield").font(.largeTitle))
                    .accessibilityHidden(true)
            }
        }
        .background {
            ForEach(model.connections) { connection in
                Color.clear.frame(width: 0, height: 0)
                    .task(id: PollScope(phase: scenePhase, generation: connection.pollGeneration)) {
                        guard scenePhase == .active, connection.configuration.role == .approver else { return }
                        await pollWhileActive(connection)
                    }
            }
        }
        .modifier(VaultInviteReceiver(model: model, opening: invite))
        .sheet(isPresented: $model.showRecoverySetupPrompt) {
            RecoveryKeySetupView(model: model)
        }
        .alert("Harness Vault", isPresented: Binding(
            get: { model.error != nil },
            set: { if !$0 { model.error = nil } }
        )) {
            Button("OK", role: .cancel) { model.error = nil }
        } message: {
            Text(model.error ?? "")
        }
    }

    private var topHeader: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 12) {
                Text("Vault")
                    .font(.system(size: 26, weight: .bold))
                Spacer()
                Button(action: model.retryPoll) {
                    Image(systemName: "arrow.clockwise")
                        .foregroundStyle(.primary)
                        .frame(minWidth: 36, minHeight: 36)
                }
                .accessibilityLabel("Refresh requests")
                Button(action: { showSettings = true }) {
                    Image(systemName: "gearshape")
                        .foregroundStyle(.primary)
                        .frame(minWidth: 36, minHeight: 36)
                }
                .accessibilityLabel("Settings")
                .accessibilityIdentifier("vault-settings")
                Button("Done", action: close)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(.primary)
                    .accessibilityIdentifier("close-vault")
            }
            Text(pendingCount > 0
                 ? "\(pendingCount) \(pendingCount == 1 ? "request" : "requests") waiting · secrets stay hidden"
                 : "Secrets stay hidden on this iPhone")
                .font(.system(size: 13))
                .foregroundStyle(.secondary)
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 10)
    }

    private var tabChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip(pendingCount > 0 ? "Requests \(pendingCount)" : "Requests", value: .requests, id: "vault-tab-requests")
                chip("Passwords and cards", value: .entries, id: "vault-tab-saved")
                chip("History", value: .history, id: "vault-tab-history")
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 10)
        }
    }

    private func chip(_ label: String, value: Tab, id: String) -> some View {
        let active = tab == value
        return Button { tab = value } label: {
            Text(label)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(active ? VaultTheme.chipActiveText(scheme) : Color.primary)
                .padding(.horizontal, 14)
                .frame(minHeight: 36)
                .background(
                    Capsule().fill(
                        active
                            ? VaultTheme.primary(scheme).opacity(scheme == .light ? 0.24 : 0.14)
                            : VaultTheme.card(scheme)
                    )
                )
                .overlay(
                    Capsule().stroke(
                        active ? VaultTheme.primary(scheme) : VaultTheme.border(scheme),
                        lineWidth: 1
                    )
                )
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(id)
    }

    func openInitialRequestIfPresent() {
        guard let targetId = pendingInitialRequestId, !targetId.isEmpty else { return }
        tab = .requests
        for connection in model.connections where connection.configuration.role == .approver {
            if let offer = connection.privateOffer, offer.requestId == targetId, connection.live(offer) {
                pendingInitialRequestId = nil
                notificationReview = InboxItem(connection: connection, kind: .privateBrowser(offer))
                return
            }
            if let req = connection.requests.first(where: { $0.id == targetId && connection.live($0) }) {
                pendingInitialRequestId = nil
                notificationReview = InboxItem(connection: connection, kind: .release(req))
                return
            }
        }
    }
    private func register() async {
        guard scenePhase == .active else { return }
        let enabled = alertsEnabled
        let granted = await notifications.refreshRegistration(enabled: enabled)
        if enabled, !granted, !Task.isCancelled {
            alertsEnabled = false
            model.error = "Allow Harness notifications in iOS Settings to enable alerts."
        }
    }

    enum Tab {
        case requests, entries, history
    }

    private struct RegistrationScope: Equatable {
        let phase: ScenePhase
        let enabled: Bool
    }

    private struct PollScope: Equatable {
        let phase: ScenePhase
        let generation: Int
    }
}

@available(iOS 17.0, *)
private struct VaultHistoryPlaceholderView: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                Text("No history yet")
                    .font(.headline)
                Text("Completed Vault requests will appear here.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
            .padding(16)
        }
    }
}
