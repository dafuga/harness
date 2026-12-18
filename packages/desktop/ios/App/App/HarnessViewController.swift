import Capacitor
import SafariServices
import UIKit

/// The one web view of the app: the same bundled renderer as the desktop, with the plugin that
/// connects this phone to a computer, the one that holds its own Hub account, and the native Vault.
class HarnessViewController: CAPBridgeViewController {
    private var initialPresentation = true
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
        let first = initialPresentation
        initialPresentation = false
        guard #available(iOS 17.0, *), presentedViewController == nil else { return }
        // A computer that launched the app with a pairing offer gets the review screen without a scan.
        if let offer = PairingHandoff.take() {
            return HarnessVaultPlugin.present(on: self, pairing: offer)
        }
        #if DEBUG && targetEnvironment(simulator)
        // UI checks open the Vault over synthetic requests, or empty with the move offered, without driving the web view.
        let arguments = ProcessInfo.processInfo.arguments
        if arguments.contains("--vault-ui-test") || arguments.contains("--vault-move-fixture") {
            return HarnessVaultPlugin.present(on: self)
        }
        #endif
        if first, let url = RemotePolicy.tasksURL {
            present(SFSafariViewController(url: url), animated: false)
        }
    }
}
