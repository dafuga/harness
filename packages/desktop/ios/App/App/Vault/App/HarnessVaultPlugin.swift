import Capacitor
import CryptoKit
import SwiftUI
import UIKit
import UserNotifications

/// Opens the native Vault and exposes only verified pending counts. No request details or entries leave native views.
@objc(HarnessVaultPlugin)
class HarnessVaultPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "HarnessVaultPlugin"
    let jsName = "HarnessVault"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pendingCount", returnType: CAPPluginReturnPromise)
    ]

    static let screenIdentifier = "harness-vault"

    @objc func pendingCount(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else {
            return call.resolve(VaultPendingCountResult.unpaired.dictionary())
        }
        Task { @MainActor in
            let result = await Self.readVerifiedPendingCount()
            call.resolve(result.dictionary())
        }
    }

    @objc func open(_ call: CAPPluginCall) {
        let requestId = call.getString("requestId")
        let viewerAvailable = call.getBool("viewerAvailable") ?? false
        DispatchQueue.main.async {
            guard #available(iOS 17.0, *) else { return call.reject("Vault needs iOS 17 or later.") }
            guard let host = self.bridge?.viewController, host.presentedViewController == nil else {
                return call.reject("Vault is already open.")
            }
            let takeOver: ((PrivateBrowserOffer) -> Void)? = viewerAvailable ? { [weak self] offer in
                self?.notifyListeners("takeOver", data: [
                    "requestId": offer.requestId,
                    "executor": offer.executor,
                    "origin": offer.origin,
                    "tabId": offer.tabId,
                    "action": offer.action
                ])
            } : nil
            HarnessVaultPlugin.present(on: host, initialRequestId: requestId, onTakeOver: takeOver)
            call.resolve()
        }
    }

    @available(iOS 17.0, *)
    @MainActor
    static func present(
        on host: UIViewController,
        invite: PairingOffer? = nil,
        initialRequestId: String? = nil,
        onTakeOver: ((PrivateBrowserOffer) -> Void)? = nil
    ) {
        UNUserNotificationCenter.current().delegate = VaultNotifications.shared
        let screen = UIHostingController(rootView: AnyView(EmptyView()))
        screen.rootView = AnyView(VaultSceneHost {
            VaultRootView(
                notifications: .shared,
                invite: invite,
                initialRequestId: initialRequestId,
                onTakeOver: onTakeOver.map { callback in
                    { offer in
                        screen.dismiss(animated: true) { callback(offer) }
                    }
                }
            ) { [weak screen] in
                screen?.dismiss(animated: true)
            }
        })
        screen.modalPresentationStyle = .fullScreen
        screen.restorationIdentifier = screenIdentifier
        host.present(screen, animated: true)
    }

    @available(iOS 17.0, *)
    @MainActor
    private static func readVerifiedPendingCount() async -> VaultPendingCountResult {
        let keychain = Keychain()
        let saved: [PairedBrokerConnection]
        do {
            guard let data = try keychain.read(PairedBrokerConnection.keychainAccount) else {
                return .unpaired
            }
            saved = try JSONDecoder().decode([PairedBrokerConnection].self, from: data)
        } catch {
            return .incomplete(paired: false)
        }
        guard !saved.isEmpty else { return .unpaired }
        let keys = DeviceKeys(keychain: keychain)
        do {
            let targets = try VaultPendingCountProjection.approverTargets(
                from: pairedEntries(from: saved),
                browserOrigins: Set(PrivateBrowserExecutorPins.keys.keys)
            )
            guard !targets.isEmpty else { return .unpaired }
            let receipts = try VaultStore(keychain: keychain, keys: keys).importReceipts()
            let source = try LiveVaultPendingSource(saved: saved, targets: targets, keys: keys)
            return await VaultPendingCountProjection.aggregate(
                targets: targets, receipts: receipts, source: source
            )
        } catch {
            return .incomplete(paired: true)
        }
    }

    @available(iOS 17.0, *)
    private static func pairedEntries(from saved: [PairedBrokerConnection]) -> [VaultPairedEntry] {
        saved.map {
            VaultPairedEntry(
                machineID: $0.machine.id,
                origin: $0.stored.configuration.origin,
                deviceID: $0.stored.configuration.deviceID,
                isApprover: $0.stored.configuration.role == .approver
            )
        }
    }
}

@available(iOS 17.0, *)
private struct LiveVaultPendingSource: VaultPendingSource {
    private struct Prepared: Sendable {
        let client: BrokerClient
        let keyBlob: Data
    }

    private let entries: [String: Prepared]

    @MainActor
    init(saved: [PairedBrokerConnection], targets: [VaultPendingTarget], keys: DeviceKeys) throws {
        var prepared: [String: Prepared] = [:]
        for target in targets {
            guard let match = saved.first(where: {
                $0.stored.configuration.origin == target.origin
                    && $0.stored.configuration.deviceID == target.deviceID
                    && $0.stored.configuration.role == .approver
            }) else { throw DeviceVaultError.invalidConfiguration }
            let connection = BrokerConnection(machine: match.machine, stored: match.stored)
            let key = try keys.signingKey(for: connection, create: false)
            let client = try match.stored.configuration.client()
            prepared[Self.key(for: target)] = Prepared(client: client, keyBlob: key.dataRepresentation)
        }
        entries = prepared
    }

    func pending(for target: VaultPendingTarget) async throws -> BrokerClient.Pending {
        let (client, sign) = try entry(for: target)
        return try await client.pending(publishing: nil, sign: sign)
    }

    func pendingImports(for target: VaultPendingTarget) async throws -> BrokerClient.PendingImports {
        let (client, sign) = try entry(for: target)
        return try await client.pendingImports(sign: sign)
    }

    func privateBrowserOffer(for target: VaultPendingTarget) async throws -> PrivateBrowserOffer? {
        let (client, sign) = try entry(for: target)
        return try await client.privateBrowserOffer(sign: sign)
    }

    private func entry(for target: VaultPendingTarget) throws -> (BrokerClient, BrokerClient.Sign) {
        guard let found = entries[Self.key(for: target)] else {
            throw DeviceVaultError.invalidConfiguration
        }
        let keyBlob = found.keyBlob
        let sign: BrokerClient.Sign = { input in
            let key = try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: keyBlob)
            return try key.signature(for: input).rawRepresentation
        }
        return (found.client, sign)
    }

    private static func key(for target: VaultPendingTarget) -> String {
        "\(target.origin)|\(target.deviceID)"
    }
}
