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
        bridge?.registerPluginInstance(HarnessDictationPlugin())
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
        guard #available(iOS 17.0, *), presentedViewController == nil else { return }
        if openPendingVaultAlert() { return }
        // A computer that launched the app with a pairing offer gets the review screen without a scan.
        if let offer = PairingHandoff.take() {
            return HarnessVaultPlugin.present(on: self, pairing: offer)
        }
        #if DEBUG && targetEnvironment(simulator)
        // UI checks open the Vault over synthetic requests, or empty with the move offered, without driving the web view.
        let arguments = ProcessInfo.processInfo.arguments
        if arguments.contains("--vault-ui-test") || arguments.contains("--vault-move-fixture") {
            HarnessVaultPlugin.present(on: self)
        }
        #endif
    }

    @available(iOS 17.0, *)
    @discardableResult
    func openPendingVaultAlert() -> Bool {
        let notifications = VaultNotifications.shared
        guard UIApplication.shared.applicationState == .active, viewIfLoaded?.window != nil,
              notifications.tappedRequest != nil else { return false }
        var host: UIViewController = self
        while let presented = host.presentedViewController {
            if presented === notifications.vaultController { return true }
            host = presented
        }
        if let transition = host.transitionCoordinator, host.isBeingPresented || host.isBeingDismissed {
            return transition.animate(alongsideTransition: nil) { [weak self] _ in
                Task { @MainActor in self?.openPendingVaultAlert() }
            }
        }
        HarnessVaultPlugin.present(on: host)
        return true
    }
}
