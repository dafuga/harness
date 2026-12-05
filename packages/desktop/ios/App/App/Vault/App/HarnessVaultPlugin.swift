import Capacitor
import SwiftUI
import UIKit
import UserNotifications

/// Opens the native Vault or reports a pending request count. No request details or entries leave native views.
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
        UNUserNotificationCenter.current().getDeliveredNotifications { delivered in
            let alerts = delivered.filter {
                $0.request.identifier == "pending-review" || BrokerPushTarget(userInfo: $0.request.content.userInfo) != nil
            }.count
            Task { @MainActor in
                let tracked = if #available(iOS 17.0, *) { VaultNotifications.shared.pendingCount } else { 0 }
                call.resolve(["count": max(tracked, alerts)])
            }
        }
    }

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard #available(iOS 17.0, *) else { return call.reject("Vault needs iOS 17 or later.") }
            guard let host = self.bridge?.viewController, host.presentedViewController == nil else {
                return call.reject("Vault is already open.")
            }
            HarnessVaultPlugin.present(on: host)
            call.resolve()
        }
    }

    @available(iOS 17.0, *)
    @MainActor
    static func present(on host: UIViewController, invite: PairingOffer? = nil) {
        UNUserNotificationCenter.current().delegate = VaultNotifications.shared
        let screen = UIHostingController(rootView: AnyView(EmptyView()))
        screen.rootView = AnyView(VaultSceneHost {
            VaultRootView(notifications: .shared, invite: invite) { [weak screen] in
                screen?.dismiss(animated: true)
            }
        })
        screen.modalPresentationStyle = .fullScreen
        screen.restorationIdentifier = screenIdentifier
        host.present(screen, animated: true)
    }
}
