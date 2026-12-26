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
    @AppStorage("vault-request-notifications") var alertsEnabled = false
    let notifications: VaultNotifications
    var invite: PairingOffer?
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
                    RequestsView(model: model, notificationReview: $notificationReview, close: nil)
                case .entries:
                    EntriesView(model: model)
                case .history:
                    VaultHistoryView(model: model)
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
private struct VaultHistoryView: View {
    let model: VaultModel
    @Environment(\.colorScheme) private var scheme

    private static let isoFractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    private static let isoPlain = ISO8601DateFormatter()
    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "EEE d MMM"
        return f
    }()
    private static let timeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        return f
    }()

    private func parsedDate(_ raw: String) -> Date? {
        Self.isoFractional.date(from: raw) ?? Self.isoPlain.date(from: raw)
    }

    private func dayHeading(_ raw: String) -> String {
        guard let date = parsedDate(raw) else { return "Recent" }
        let cal = Calendar.current
        if cal.isDateInToday(date) { return "Today" }
        if cal.isDateInYesterday(date) { return "Yesterday" }
        return Self.dayFormatter.string(from: date)
    }

    private func readableTime(_ raw: String) -> String {
        guard let date = parsedDate(raw) else { return "" }
        return Self.timeFormatter.string(from: date)
    }

    private func outcomeInfo(_ raw: String) -> (label: String, color: Color) {
        switch raw {
        case "approved": return ("Approved", .green)
        case "refused": return ("Refused", .red)
        case "ended": return ("Ended", .secondary)
        case "failed": return ("Did not work", .red)
        default: return ("No answer", .secondary)
        }
    }

    private var dayGroups: [(day: String, rows: [BrokerClient.HistoryEntry])] {
        var order: [String] = []
        var map: [String: [BrokerClient.HistoryEntry]] = [:]
        for row in model.history {
            let key = dayHeading(row.time)
            if map[key] == nil { order.append(key) }
            map[key, default: []].append(row)
        }
        return order.map { (day: $0, rows: map[$0] ?? []) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let err = model.historyError {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(err).font(.system(size: 16, weight: .semibold))
                        Text("Check your connection to your Mac and try again.")
                            .font(.system(size: 13)).foregroundStyle(.secondary)
                        Button {
                            Task { await model.loadHistory() }
                        } label: {
                            Text("Try again")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(VaultTheme.primaryContrast(scheme))
                                .padding(.horizontal, 18).frame(minHeight: 40)
                                .background(Capsule().fill(VaultTheme.primary(scheme)))
                        }
                        .buttonStyle(.plain)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
                }
                if dayGroups.isEmpty && model.historyError == nil {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("No history yet").font(.system(size: 16, weight: .semibold))
                        Text("Completed Vault requests will appear here.")
                            .font(.system(size: 13)).foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
                }
                ForEach(dayGroups, id: \.day) { group in
                        VStack(alignment: .leading, spacing: 12) {
                            Text(group.day).font(.system(size: 17, weight: .bold))
                            ForEach(Array(group.rows.enumerated()), id: \.element.id) { idx, row in
                                if idx > 0 { Divider() }
                                let info = outcomeInfo(row.outcome)
                                HStack(alignment: .center, spacing: 10) {
                                    Circle().fill(info.color).frame(width: 8, height: 8)
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text("\(row.site) · \(row.action)")
                                            .font(.system(size: 15, weight: .semibold))
                                        Text([row.item, readableTime(row.time)].filter { !$0.isEmpty }.joined(separator: " · "))
                                            .font(.system(size: 13)).foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text(info.label)
                                        .font(.system(size: 12, weight: .semibold))
                                        .foregroundStyle(info.color)
                                        .padding(.horizontal, 10).padding(.vertical, 4)
                                        .background(Capsule().fill(info.color.opacity(0.14)))
                                }
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(16)
                        .background(RoundedRectangle(cornerRadius: 16).fill(VaultTheme.card(scheme)))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(VaultTheme.border(scheme), lineWidth: 1))
                }
            }
            .padding(16)
        }
        .task { await model.loadHistory() }
        .refreshable { await model.loadHistory() }
    }
}
