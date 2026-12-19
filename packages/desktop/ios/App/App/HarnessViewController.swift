import Capacitor
import UIKit

/// The one web view of the app: the same bundled renderer as the desktop, with the plugin that
/// connects this phone to a computer, the one that holds its own Hub account, and the native Vault.
class HarnessViewController: CAPBridgeViewController {
    private let appearance = HarnessAppearance()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HarnessRemotePlugin())
        bridge?.registerPluginInstance(HarnessAccountPlugin())
        bridge?.registerPluginInstance(HarnessVaultPlugin())
        if let webView { appearance.follow(webView, in: self) }
    }

    /// Dark text on a light page, light text on a dark one.
    override open var preferredStatusBarStyle: UIStatusBarStyle {
        appearance.isLight ? .darkContent : .lightContent
    }

    override open func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        view.window?.overrideUserInterfaceStyle = appearance.isLight ? .light : .dark
    }

    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        #if targetEnvironment(simulator)
        if #available(iOS 17.0, *), presentedViewController == nil, ProtectedLive.enabled {
            return ProtectedLive.present(self)
        }
        #endif
        #if DEBUG && targetEnvironment(simulator)
        VaultInviteFixture.placeIfRequested()
        #endif
        observeActivation()
        receiveVaultInvite()
        #if DEBUG && targetEnvironment(simulator)
        // UI checks open the Vault over synthetic requests, or empty with the move offered, without driving the web view.
        let arguments = ProcessInfo.processInfo.arguments
        if #available(iOS 17.0, *), presentedViewController == nil,
           arguments.contains("--vault-ui-test") || arguments.contains("--vault-move-fixture") {
            HarnessVaultPlugin.present(on: self)
        }
        #endif
    }

    private func observeActivation() {
        let center = NotificationCenter.default
        center.removeObserver(self, name: UIApplication.didBecomeActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(receiveVaultInvite),
                           name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    /// Opens pairing for an invite a trusted Mac left in the app container. An open Vault takes its own.
    @objc private func receiveVaultInvite() {
        guard #available(iOS 17.0, *), UIApplication.shared.applicationState != .background else { return }
        var top: UIViewController = self
        while let next = top.presentedViewController {
            if next.restorationIdentifier == HarnessVaultPlugin.screenIdentifier { return }
            top = next
        }
        guard let invite = VaultInvite.take(from: FileManager.default.temporaryDirectory) else { return }
        HarnessVaultPlugin.present(on: top, invite: invite)
    }
}
